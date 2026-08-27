const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { redactText } = require('./diagnostic-redaction.cjs');

const PLAYLIST_WAIT_MS = 24000;
const PLAYLIST_POLL_MS = 120;
const MAX_STDERR_LENGTH = 12000;
const TRANSCODE_DIRECTORY_PREFIX = 'nexora-transcode-';
const SESSION_OWNER_FILE = '.nexora-session.json';
const MAX_SESSION_BYTES = 8 * 1024 * 1024 * 1024;
const MAX_SESSION_MS = 12 * 60 * 60 * 1000;
const RESOURCE_CHECK_INTERVAL_MS = 15000;
const STALE_DIRECTORY_AGE_MS = 24 * 60 * 60 * 1000;
const UNOWNED_DIRECTORY_AGE_MS = 60 * 60 * 1000;
const BENCHMARK_PROFILES = Object.freeze({
  production: {},
  'segment-1-ready-1': { segmentDuration: 1, readySegments: 1 },
  'segment-1-ready-2': { segmentDuration: 1, readySegments: 2 },
  'segment-2-ready-1': { segmentDuration: 2, readySegments: 1 },
  'segment-4-ready-1': { segmentDuration: 4, readySegments: 1 },
  'accurate-output-seek': { seekMode: 'output' },
  'remux-copy': { videoMode: 'copy', audioMode: 'copy', readySegments: 1 },
  videotoolbox: { videoMode: 'videotoolbox' },
});
const DEFAULT_TRANSCODE_PROFILE = Object.freeze({
  segmentDuration: 2,
  readySegments: 2,
  seekMode: 'input',
  videoMode: 'software',
  audioMode: 'aac',
});

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function resolveFfmpegPath() {
  const configuredPath = String(process.env.NEXORA_FFMPEG_PATH || '').trim();
  if (configuredPath) return configuredPath;

  // ffmpeg-static lives inside app.asar when packaged, but its executable is
  // unpacked so the OS can launch it. Rewriting the path is the documented
  // Electron packaging pattern for native executables.
  const staticPath = require('ffmpeg-static');
  return staticPath.replace('app.asar', 'app.asar.unpacked');
}

function buildHeaderBlock(headers = {}) {
  return Object.entries(headers)
    .filter(([name, value]) => name && value && !/^(host|content-length|connection)$/i.test(name))
    .map(([name, value]) => `${name}: ${String(value).replace(/[\r\n]+/g, ' ')}`)
    .join('\r\n');
}

function contentTypeFor(fileName) {
  if (fileName.endsWith('.m3u8')) return 'application/vnd.apple.mpegurl';
  if (fileName.endsWith('.ts')) return 'video/mp2t';
  return 'application/octet-stream';
}

async function directorySize(directory) {
  const entries = await fsp.readdir(directory, { withFileTypes: true });
  let total = 0;
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    total += (await fsp.stat(path.join(directory, entry.name))).size;
  }
  return total;
}

function isProcessAlive(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return false;
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return error?.code === 'EPERM';
  }
}

async function cleanupStaleDirectories() {
  const tempDirectory = os.tmpdir();
  const entries = await fsp.readdir(tempDirectory, { withFileTypes: true }).catch(() => []);
  const now = Date.now();
  await Promise.all(entries
    .filter((entry) => entry.isDirectory() && entry.name.startsWith(TRANSCODE_DIRECTORY_PREFIX))
    .map(async (entry) => {
      const directory = path.join(tempDirectory, entry.name);
      const stats = await fsp.stat(directory).catch(() => null);
      const owner = await fsp.readFile(path.join(directory, SESSION_OWNER_FILE), 'utf8')
        .then((value) => JSON.parse(value))
        .catch(() => null);
      const ownerIsGone = Number.isInteger(owner?.pid) && !isProcessAlive(owner.pid);
      const staleOwnedDirectory = Boolean(owner) && stats && now - stats.mtimeMs >= STALE_DIRECTORY_AGE_MS;
      const staleUnownedDirectory = !owner && stats && now - stats.mtimeMs >= UNOWNED_DIRECTORY_AGE_MS;
      if (stats && (ownerIsGone || staleOwnedDirectory || staleUnownedDirectory)) {
        await fsp.rm(directory, { recursive: true, force: true }).catch(() => {});
      }
    }));
}

async function sampleProcessUsage(pid) {
  if (!Number.isInteger(pid) || pid <= 0) return null;
  return new Promise((resolve) => {
    const child = spawn('ps', ['-o', '%cpu=,rss=', '-p', String(pid)], { stdio: ['ignore', 'pipe', 'ignore'] });
    let output = '';
    child.stdout.on('data', (chunk) => { output += chunk.toString(); });
    child.once('error', () => resolve(null));
    child.once('exit', () => {
      const [cpuPercent, rssKb] = output.trim().split(/\s+/).map(Number);
      resolve(Number.isFinite(cpuPercent) && Number.isFinite(rssKb) ? { cpuPercent, rssKb } : null);
    });
  });
}

async function probeSourceCodecs(ffmpegPath, { url, headers = {}, startTime = 0, audioTrack = 0 }) {
  const headerBlock = buildHeaderBlock(headers);
  const args = ['-hide_banner', '-loglevel', 'info', '-nostdin', '-rw_timeout', '15000000'];
  if (headerBlock) args.push('-headers', `${headerBlock}\r\n`);
  if (Number(startTime) > 0) args.push('-ss', String(Math.max(0, Number(startTime))));
  args.push(
    '-i', url,
    '-map', '0:v:0?',
    '-map', `0:a:${Math.max(0, Math.floor(Number(audioTrack) || 0))}?`,
    '-t', '0.1', '-f', 'null', '-',
  );
  return new Promise((resolve) => {
    const child = spawn(ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    let stderr = '';
    const timer = setTimeout(() => child.kill('SIGKILL'), 15000);
    child.stderr.on('data', (chunk) => { stderr = `${stderr}${chunk.toString()}`.slice(-MAX_STDERR_LENGTH); });
    child.once('error', () => {
      clearTimeout(timer);
      resolve({ videoCodec: null, audioCodec: null, ok: false });
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      const inputDetails = stderr.split(/Output #0/)[0];
      const videoCodec = inputDetails.match(/Stream #0:\d+(?:\[[^\]]+\])?(?:\([^)]*\))?: Video: ([^,\s]+)/)?.[1] || null;
      const audioCodec = inputDetails.match(/Stream #0:\d+(?:\[[^\]]+\])?(?:\([^)]*\))?: Audio: ([^,\s]+)/)?.[1] || null;
      resolve({ videoCodec, audioCodec, ok: code === 0 || Boolean(videoCodec || audioCodec) });
    });
  });
}

function normalizeTranscodeProfile(profile = {}) {
  const segmentDuration = [1, 2, 4].includes(Number(profile.segmentDuration))
    ? Number(profile.segmentDuration)
    : DEFAULT_TRANSCODE_PROFILE.segmentDuration;
  return {
    segmentDuration,
    readySegments: Math.max(1, Math.min(3, Math.floor(Number(profile.readySegments) || DEFAULT_TRANSCODE_PROFILE.readySegments))),
    seekMode: profile.seekMode === 'output' ? 'output' : 'input',
    videoMode: ['software', 'videotoolbox', 'copy'].includes(profile.videoMode) ? profile.videoMode : 'software',
    audioMode: profile.audioMode === 'copy' ? 'copy' : 'aac',
  };
}

function buildFfmpegArgs({
  url,
  headers = {},
  mediaType = 'unknown',
  startTime = 0,
  audioTrack = 0,
  directory,
  profile = DEFAULT_TRANSCODE_PROFILE,
}) {
  const playlistPath = path.join(directory, 'index.m3u8');
  const segmentPattern = path.join(directory, 'segment-%06d.ts');
  const isLive = mediaType === 'live';
  const headerBlock = buildHeaderBlock(headers);
  const safeAudioTrack = Math.max(0, Math.floor(Number(audioTrack) || 0));
  const normalizedProfile = normalizeTranscodeProfile(profile);
  const args = [
    '-hide_banner', '-loglevel', 'warning', '-nostdin',
    '-rw_timeout', '15000000',
  ];
  if (headerBlock) args.push('-headers', `${headerBlock}\r\n`);
  if (normalizedProfile.videoMode === 'videotoolbox') args.push('-hwaccel', 'videotoolbox');
  if (!isLive && Number(startTime) > 0 && normalizedProfile.seekMode === 'input') {
    args.push('-ss', String(Math.max(0, Number(startTime))));
  }
  args.push(
    '-i', url,
    '-map', '0:v:0?',
    '-map', `0:a:${safeAudioTrack}?`,
    '-sn', '-dn',
  );
  if (!isLive && Number(startTime) > 0 && normalizedProfile.seekMode === 'output') {
    args.push('-ss', String(Math.max(0, Number(startTime))));
  }
  if (normalizedProfile.videoMode === 'copy') {
    args.push('-c:v', 'copy');
  } else if (normalizedProfile.videoMode === 'videotoolbox') {
    args.push('-c:v', 'h264_videotoolbox', '-profile:v', 'main', '-pix_fmt', 'yuv420p');
  } else {
    args.push(
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'zerolatency',
      '-profile:v', 'main', '-pix_fmt', 'yuv420p',
      '-g', '48', '-keyint_min', '48', '-sc_threshold', '0',
    );
  }
  if (normalizedProfile.audioMode === 'copy') {
    args.push('-c:a', 'copy');
  } else {
    args.push('-c:a', 'aac', '-b:a', '160k', '-ac', '2', '-ar', '48000');
  }
  args.push(
    '-max_muxing_queue_size', '2048',
    '-f', 'hls', '-hls_time', String(normalizedProfile.segmentDuration), '-hls_segment_type', 'mpegts',
    '-hls_segment_filename', segmentPattern,
  );
  if (isLive) {
    args.push('-hls_list_size', '8', '-hls_flags', 'delete_segments+append_list+omit_endlist+independent_segments+temp_file');
  } else {
    args.push('-hls_list_size', '0', '-hls_playlist_type', 'event', '-hls_flags', 'independent_segments+temp_file');
  }
  args.push(playlistPath);
  return args;
}

class TranscodeManager {
  constructor({ host = '127.0.0.1' } = {}) {
    this.server = null;
    this.port = 0;
    this.session = null;
    this.ffmpegPath = resolveFfmpegPath();
    this.host = host;
    this.lastRequest = null;
  }

  async ensureServer() {
    if (this.server?.listening) return;

    this.server = http.createServer((request, response) => {
      response.setHeader('Access-Control-Allow-Origin', '*');
      response.setHeader('Cache-Control', 'no-store');

      const requestUrl = new URL(request.url || '/', 'http://127.0.0.1');
      const parts = requestUrl.pathname.split('/').filter(Boolean);
      const session = this.session;
      if (!session || parts.length !== 2 || parts[0] !== session.id) {
        response.writeHead(404).end();
        return;
      }

      const fileName = path.basename(parts[1]);
      if (fileName !== parts[1] || !/^(?:index\.m3u8|segment-\d+\.ts)$/.test(fileName)) {
        response.writeHead(400).end();
        return;
      }

      const filePath = path.join(session.directory, fileName);
      session.lastAccessAt = Date.now();
      fs.stat(filePath, (error, stats) => {
        if (error || !stats.isFile()) {
          response.writeHead(404).end();
          return;
        }
        response.writeHead(200, {
          'Content-Type': contentTypeFor(fileName),
          'Content-Length': stats.size,
        });
        fs.createReadStream(filePath).pipe(response);
      });
    });

    await new Promise((resolve, reject) => {
      this.server.once('error', reject);
      this.server.listen(0, this.host, () => {
        this.server.off('error', reject);
        this.port = this.server.address().port;
        resolve();
      });
    });
  }

  async waitForPlaylist(session) {
    const playlistPath = path.join(session.directory, 'index.m3u8');
    const deadline = Date.now() + PLAYLIST_WAIT_MS;
    session.startedAt ||= Date.now();
    session.profile ||= normalizeTranscodeProfile();
    session.metrics ||= {};
    while (Date.now() < deadline) {
      if (this.session !== session) throw new Error('Transcoding was cancelled.');
      if (session.exited) throw new Error(session.stderr || 'FFmpeg stopped before playback became ready.');
      try {
        const entries = await fsp.readdir(session.directory);
        const segmentEntries = entries.filter((entry) => /^segment-\d+\.ts$/.test(entry));
        if (segmentEntries.length && session.metrics.firstSegmentMs == null) {
          session.metrics.firstSegmentMs = Date.now() - session.startedAt;
        }
        const playlist = await fsp.readFile(playlistPath, 'utf8');
        if (session.metrics.manifestMs == null) session.metrics.manifestMs = Date.now() - session.startedAt;
        const segmentNames = [...playlist.matchAll(/^(segment-\d+\.ts)$/gm)].map((match) => match[1]);
        const readySegments = segmentNames.filter((segmentName) => fs.existsSync(path.join(session.directory, segmentName)));
        // Starting as soon as the first segment exists leaves only a few
        // milliseconds buffered by the time Chromium reaches its end. Wait
        // for a second complete segment so the in-app player starts with a
        // real cushion and does not immediately emit bufferStalledError.
        if (readySegments.length >= session.profile.readySegments) {
          session.metrics.playlistReadyMs = Date.now() - session.startedAt;
          session.metrics.readySegmentCount = readySegments.length;
          return session.metrics;
        }
      } catch {
        // FFmpeg creates the playlist after its first complete segment.
      }
      await sleep(PLAYLIST_POLL_MS);
    }
    throw new Error(session.stderr || 'FFmpeg did not produce a playable stream in time.');
  }

  monitorSession(session) {
    session.resourceTimer = globalThis.setInterval(async () => {
      if (this.session !== session) return;
      const bytes = await directorySize(session.directory).catch(() => 0);
      session.outputBytes = bytes;
      if (bytes > MAX_SESSION_BYTES && !session.exited) {
        session.stderr = 'FFmpeg output exceeded Nexora\'s temporary storage limit.';
        session.child.kill('SIGTERM');
      }
    }, RESOURCE_CHECK_INTERVAL_MS);
    session.resourceTimer.unref?.();
    session.lifetimeTimer = setTimeout(() => {
      if (this.session === session && !session.exited) {
        session.stderr = 'FFmpeg session reached Nexora\'s maximum playback lifetime.';
        session.child.kill('SIGTERM');
      }
    }, MAX_SESSION_MS);
    session.lifetimeTimer.unref?.();
  }

  clearSessionTimers(session) {
    globalThis.clearInterval(session?.resourceTimer);
    clearTimeout(session?.lifetimeTimer);
  }

  async start(
    { url, headers = {}, mediaType = 'unknown', startTime = 0, audioTrack = 0 } = {},
    { profile = DEFAULT_TRANSCODE_PROFILE, rememberSource = true } = {},
  ) {
    if (!/^https?:\/\//i.test(String(url || ''))) {
      return { ok: false, error: 'A valid HTTP media URL is required.' };
    }
    if (!fs.existsSync(this.ffmpegPath)) {
      return { ok: false, error: 'The bundled FFmpeg decoder is unavailable.' };
    }
    if (rememberSource) {
      this.lastRequest = { url, headers: { ...headers }, mediaType, startTime, audioTrack };
    }

    const requestStartedAt = Date.now();
    const stopResult = await this.stop();
    const stopMs = Date.now() - requestStartedAt;
    const serverStartedAt = Date.now();
    await this.ensureServer();
    const serverEnsureMs = Date.now() - serverStartedAt;
    const staleCleanupStartedAt = Date.now();
    await cleanupStaleDirectories();
    const staleCleanupMs = Date.now() - staleCleanupStartedAt;

    const sessionSetupStartedAt = Date.now();
    const id = randomUUID();
    const directory = await fsp.mkdtemp(path.join(os.tmpdir(), TRANSCODE_DIRECTORY_PREFIX));
    await fsp.writeFile(path.join(directory, SESSION_OWNER_FILE), JSON.stringify({
      pid: process.pid,
      createdAt: new Date().toISOString(),
    }), { mode: 0o600 });
    const isLive = mediaType === 'live';
    const normalizedProfile = normalizeTranscodeProfile(profile);
    const args = buildFfmpegArgs({
      url,
      headers,
      mediaType,
      startTime,
      audioTrack,
      directory,
      profile: normalizedProfile,
    });

    const child = spawn(this.ffmpegPath, args, { stdio: ['ignore', 'ignore', 'pipe'] });
    const startedAt = Date.now();
    const session = {
      id,
      directory,
      child,
      exited: false,
      stderr: '',
      outputBytes: 0,
      lastAccessAt: Date.now(),
      startTime: !isLive ? Math.max(0, Number(startTime) || 0) : 0,
      startedAt,
      profile: normalizedProfile,
      metrics: {
        previousStopMs: stopMs,
        previousCleanupMs: Number(stopResult?.cleanupMs || 0),
        serverEnsureMs,
        staleCleanupMs,
        sessionSetupMs: startedAt - sessionSetupStartedAt,
        preFfmpegTotalMs: startedAt - requestStartedAt,
        firstOutputProgressMs: null,
        firstOutputTimeSeconds: null,
        firstSegmentMs: null,
        manifestMs: null,
        playlistReadyMs: null,
        readySegmentCount: 0,
      },
    };
    this.session = session;

    child.stderr.on('data', (chunk) => {
      const text = chunk.toString();
      session.stderr = redactText(`${session.stderr}${text}`).slice(-MAX_STDERR_LENGTH);
    });
    child.once('error', (error) => {
      session.stderr = redactText(error.message);
      session.exited = true;
    });
    child.once('exit', () => {
      session.exited = true;
    });
    this.monitorSession(session);

    try {
      await this.waitForPlaylist(session);
      return {
        ok: true,
        url: `http://127.0.0.1:${this.port}/${id}/index.m3u8`,
        startTime: session.startTime,
        engine: 'ffmpeg-hls',
        metrics: {
          ...session.metrics,
          totalReadyMs: Date.now() - requestStartedAt,
          segmentDuration: normalizedProfile.segmentDuration,
          seekMode: normalizedProfile.seekMode,
          videoMode: normalizedProfile.videoMode,
          audioMode: normalizedProfile.audioMode,
        },
      };
    } catch (error) {
      await this.stop();
      return { ok: false, error: error.message || 'Unable to convert this stream.' };
    }
  }

  async benchmarkLastSource(profileNames = []) {
    if (!this.lastRequest) return { ok: false, error: 'No real transcode source has been used in this session.' };
    const requestedProfiles = [...new Set(profileNames)]
      .filter((name) => Object.hasOwn(BENCHMARK_PROFILES, name))
      .slice(0, 8);
    if (!requestedProfiles.length) return { ok: false, error: 'No allowed benchmark profiles were requested.' };

    const source = { ...this.lastRequest, headers: { ...this.lastRequest.headers } };
    const sourceProbe = await probeSourceCodecs(this.ffmpegPath, source);
    const results = [];
    for (const name of requestedProfiles) {
      const result = await this.start(source, { profile: BENCHMARK_PROFILES[name], rememberSource: false });
      if (!result.ok) {
        results.push({ name, ok: false, error: result.error || 'Profile failed.' });
        continue;
      }
      await sleep(600);
      const session = this.session;
      const entries = session
        ? await fsp.readdir(session.directory).catch(() => [])
        : [];
      const outputBytes = session
        ? await directorySize(session.directory).catch(() => 0)
        : 0;
      const processUsage = await sampleProcessUsage(session?.child?.pid);
      results.push({
        name,
        ok: true,
        metrics: result.metrics,
        outputBytes,
        segmentCount: entries.filter((entry) => /^segment-\d+\.ts$/.test(entry)).length,
        processExited: Boolean(session?.exited),
        processUsage,
      });
    }
    await this.stop();
    return { ok: true, sourceProbe, results };
  }

  async startLastSourceProfile(profileName) {
    if (!this.lastRequest) return { ok: false, error: 'No real transcode source has been used in this session.' };
    if (!Object.hasOwn(BENCHMARK_PROFILES, profileName)) {
      return { ok: false, error: 'The requested benchmark profile is not allowed.' };
    }
    const source = { ...this.lastRequest, headers: { ...this.lastRequest.headers } };
    return this.start(source, { profile: BENCHMARK_PROFILES[profileName], rememberSource: false });
  }

  async stop() {
    const session = this.session;
    this.session = null;
    if (!session) return { ok: true, cleanupMs: 0 };

    const stopStartedAt = Date.now();

    this.clearSessionTimers(session);
    if (!session.exited && !session.child.killed) {
      const exitPromise = once(session.child, 'exit').catch(() => {});
      session.child.kill('SIGTERM');
      await Promise.race([exitPromise, sleep(1200)]);
      if (!session.exited) {
        session.child.kill('SIGKILL');
        await Promise.race([exitPromise, sleep(500)]);
      }
    }
    await fsp.rm(session.directory, { recursive: true, force: true }).catch(() => {});
    return { ok: true, cleanupMs: Date.now() - stopStartedAt };
  }

  async destroy() {
    await this.stop();
    if (!this.server) return;
    const server = this.server;
    this.server = null;
    await new Promise((resolve) => server.close(resolve));
  }
}

module.exports = {
  TranscodeManager,
  buildFfmpegArgs,
  buildHeaderBlock,
  cleanupStaleDirectories,
  DEFAULT_TRANSCODE_PROFILE,
  normalizeTranscodeProfile,
  BENCHMARK_PROFILES,
  probeSourceCodecs,
  sampleProcessUsage,
};
