const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  TranscodeManager,
  buildFfmpegArgs,
  buildHeaderBlock,
  cleanupStaleDirectories,
} = require('./transcode-manager.cjs');

test('provider headers are sanitized before reaching FFmpeg', () => {
  const result = buildHeaderBlock({
    Authorization: 'Bearer safe\r\nInjected: no',
    Host: 'attacker.example',
    Connection: 'keep-alive',
    Referer: 'https://provider.example/',
  });

  assert.equal(result.includes('\r\nInjected:'), false);
  assert.equal(result.includes('Host:'), false);
  assert.equal(result.includes('Connection:'), false);
  assert.match(result, /Authorization: Bearer safe Injected: no/);
  assert.match(result, /Referer: https:\/\/provider\.example\//);
});

test('VOD arguments preserve seek position and selected audio track', () => {
  const directory = path.join(os.tmpdir(), 'nexora-args-test');
  const args = buildFfmpegArgs({
    url: 'https://provider.example/movie.ts?token=value',
    mediaType: 'movie',
    startTime: 731.5,
    audioTrack: 2,
    directory,
  });

  assert.deepEqual(args.slice(args.indexOf('-ss'), args.indexOf('-ss') + 2), ['-ss', '731.5']);
  assert.equal(args[args.indexOf('-i') + 1], 'https://provider.example/movie.ts?token=value');
  assert.equal(args[args.indexOf('-map', args.indexOf('-map') + 1) + 1], '0:a:2?');
  assert.equal(args.includes('event'), true);
  assert.deepEqual(args.slice(args.indexOf('-hls_time'), args.indexOf('-hls_time') + 2), ['-hls_time', '2']);
  assert.equal(args.at(-1), path.join(directory, 'index.m3u8'));
});

test('controlled seek profiles keep fast seek before input and accurate seek after input', () => {
  const directory = path.join(os.tmpdir(), 'nexora-seek-profile-test');
  const fastArgs = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv',
    mediaType: 'movie',
    startTime: 900,
    directory,
    profile: { seekMode: 'input', segmentDuration: 1, readySegments: 1 },
  });
  const accurateArgs = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv',
    mediaType: 'movie',
    startTime: 900,
    directory,
    profile: { seekMode: 'output', segmentDuration: 4, readySegments: 2 },
  });

  assert.ok(fastArgs.indexOf('-ss') < fastArgs.indexOf('-i'));
  assert.ok(accurateArgs.indexOf('-ss') > accurateArgs.indexOf('-i'));
  assert.deepEqual(fastArgs.slice(fastArgs.indexOf('-hls_time'), fastArgs.indexOf('-hls_time') + 2), ['-hls_time', '1']);
  assert.deepEqual(accurateArgs.slice(accurateArgs.indexOf('-hls_time'), accurateArgs.indexOf('-hls_time') + 2), ['-hls_time', '4']);
});

test('experimental codec profiles are explicit and never alter the production default', () => {
  const directory = path.join(os.tmpdir(), 'nexora-codec-profile-test');
  const defaults = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv', mediaType: 'movie', directory,
  });
  const remux = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv',
    mediaType: 'movie',
    directory,
    profile: { videoMode: 'copy', audioMode: 'copy' },
  });
  const hardware = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv',
    mediaType: 'movie',
    directory,
    profile: { videoMode: 'videotoolbox' },
  });

  assert.equal(defaults[defaults.indexOf('-c:v') + 1], 'libx264');
  assert.equal(defaults[defaults.indexOf('-c:a') + 1], 'aac');
  assert.equal(remux[remux.indexOf('-c:v') + 1], 'copy');
  assert.equal(remux[remux.indexOf('-c:a') + 1], 'copy');
  assert.ok(hardware.indexOf('-hwaccel') < hardware.indexOf('-i'));
  assert.equal(hardware[hardware.indexOf('-c:v') + 1], 'h264_videotoolbox');
});

test('live arguments use a bounded rolling playlist', () => {
  const args = buildFfmpegArgs({
    url: 'https://provider.example/live.ts',
    mediaType: 'live',
    startTime: 900,
    directory: path.join(os.tmpdir(), 'nexora-live-args-test'),
  });

  assert.equal(args.includes('-ss'), false);
  assert.deepEqual(args.slice(args.indexOf('-hls_list_size'), args.indexOf('-hls_list_size') + 2), ['-hls_list_size', '8']);
  assert.match(args[args.indexOf('-hls_flags') + 1], /delete_segments/);
});

test('production FFmpeg avoids high-frequency progress callbacks on the Electron main loop', () => {
  const args = buildFfmpegArgs({
    url: 'https://provider.example/movie.mkv',
    mediaType: 'movie',
    directory: path.join(os.tmpdir(), 'nexora-progress-args-test'),
  });

  assert.equal(args.includes('-progress'), false);
  assert.equal(args.includes('-stats_period'), false);
  assert.equal(args.includes('pipe:2'), false);
});

test('invalid media URLs are rejected before a process or server starts', async () => {
  const manager = new TranscodeManager();
  const result = await manager.start({ url: 'file:///private/movie.mkv' });
  assert.equal(result.ok, false);
  assert.match(result.error, /valid HTTP media URL/);
  await manager.destroy();
});

test('transcoded playback waits for a two-segment startup cushion', async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-ready-'));
  const manager = new TranscodeManager();
  const session = { directory, exited: false, stderr: '' };
  manager.session = session;

  await fs.writeFile(path.join(directory, 'segment-000000.ts'), 'first');
  await fs.writeFile(path.join(directory, 'index.m3u8'), '#EXTM3U\nsegment-000000.ts\n');

  const startedAt = Date.now();
  const readyPromise = manager.waitForPlaylist(session);
  const secondSegmentTimer = setTimeout(async () => {
    await fs.writeFile(path.join(directory, 'segment-000001.ts'), 'second');
    await fs.writeFile(
      path.join(directory, 'index.m3u8'),
      '#EXTM3U\nsegment-000000.ts\nsegment-000001.ts\n',
    );
  }, 160);

  await readyPromise;
  clearTimeout(secondSegmentTimer);
  assert.ok(Date.now() - startedAt >= 120);
  assert.equal(session.metrics.readySegmentCount, 2);
  assert.ok(session.metrics.firstSegmentMs >= 0);
  assert.ok(session.metrics.manifestMs >= 0);
  assert.ok(session.metrics.playlistReadyMs >= 120);
  manager.session = null;
  await fs.rm(directory, { recursive: true, force: true });
});

test('stale Nexora transcode directories are removed without touching recent sessions', async () => {
  const staleDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-'));
  const recentDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-'));
  const staleDate = new Date(Date.now() - (25 * 60 * 60 * 1000));
  await fs.utimes(staleDirectory, staleDate, staleDate);

  await cleanupStaleDirectories();

  await assert.rejects(fs.stat(staleDirectory));
  assert.equal((await fs.stat(recentDirectory)).isDirectory(), true);
  await fs.rm(recentDirectory, { recursive: true, force: true });
});

test('recent transcode output from a dead owner process is removed', async () => {
  const orphanedDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-'));
  await fs.writeFile(
    path.join(orphanedDirectory, '.nexora-session.json'),
    JSON.stringify({ pid: 2147483647, createdAt: new Date().toISOString() }),
  );

  await cleanupStaleDirectories();

  await assert.rejects(fs.stat(orphanedDirectory));
});

test('old ownerless transcode output is reclaimed without touching recent ownerless work', async () => {
  const staleDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-'));
  const recentDirectory = await fs.mkdtemp(path.join(os.tmpdir(), 'nexora-transcode-'));
  const staleDate = new Date(Date.now() - (65 * 60 * 1000));
  await fs.utimes(staleDirectory, staleDate, staleDate);

  await cleanupStaleDirectories();

  await assert.rejects(fs.stat(staleDirectory));
  assert.equal((await fs.stat(recentDirectory)).isDirectory(), true);
  await fs.rm(recentDirectory, { recursive: true, force: true });
});
