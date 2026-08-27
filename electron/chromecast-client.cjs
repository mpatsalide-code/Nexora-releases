const { EventEmitter } = require('node:events');
const { Bonjour } = require('bonjour-service');
const { Client, DefaultMediaReceiver } = require('castv2-client');

function noop() {}

function firstIpv4(service = {}) {
  return (service.addresses || []).find((address) => /^\d{1,3}(?:\.\d{1,3}){3}$/.test(address)) || service.host || '';
}

function textValue(value) {
  if (Buffer.isBuffer(value)) return value.toString('utf8');
  return value == null ? '' : String(value);
}

function toCastMedia(resource = {}) {
  const contentType = textValue(resource.contentType) || 'video/mp4';

  const media = {
    contentId: textValue(resource.url || resource),
    contentType,
  };
  if (resource.cover) {
    media.metadata = {
      metadataType: 0,
      title: textValue(resource.cover.title),
      images: resource.cover.url ? [{ url: textValue(resource.cover.url) }] : [],
    };
  }
  return media;
}

class ChromecastDevice extends EventEmitter {
  constructor({ name, friendlyName, host }) {
    super();
    this.name = name;
    this.friendlyName = friendlyName || name;
    this.host = host;
    this.client = null;
    this.player = null;
  }

  connect(callback) {
    try {
      this.client?.close();
    } catch {
      // Ignore stale Cast connection cleanup.
    }

    const client = new Client();
    this.client = client;
    let settled = false;
    const finish = (error) => {
      if (settled) return;
      settled = true;
      callback(error || null);
    };
    client.once('error', finish);
    client.connect(this.host, () => {
      client.removeListener('error', finish);
      finish(null);
    });
  }

  play(resource, options, callback) {
    if (typeof options === 'function') {
      callback = options;
      options = {};
    }
    callback = callback || noop;
    options = options || {};

    this.connect((connectError) => {
      if (connectError) {
        callback(connectError);
        return;
      }
      this.client.launch(DefaultMediaReceiver, (launchError, player) => {
        if (launchError) {
          callback(launchError);
          return;
        }
        this.player = player;
        player.on('status', (status) => this.emit('status', status));
        player.load(toCastMedia(resource), {
          autoplay: true,
          currentTime: Number(options.startTime || 0),
        }, callback);
      });
    });
  }

  withPlayer(action, callback = noop) {
    if (!this.player) {
      callback(new Error('No active Chromecast media session.'));
      return;
    }
    action(this.player, callback);
  }

  pause(callback) {
    this.withPlayer((player, done) => player.pause(done), callback);
  }

  resume(callback) {
    this.withPlayer((player, done) => player.play(done), callback);
  }

  setVolume(level, callback = noop) {
    if (!this.client) {
      callback(new Error('No active Chromecast session.'));
      return;
    }
    this.client.setVolume({ level: Math.min(1, Math.max(0, Number(level) || 0)) }, callback);
  }

  setMuted(muted, callback = noop) {
    if (!this.client) {
      callback(new Error('No active Chromecast session.'));
      return;
    }
    this.client.setVolume({ muted: Boolean(muted) }, callback);
  }

  stop(callback) {
    this.withPlayer((player, done) => player.stop(done), callback);
  }

  seekTo(currentTime, callback) {
    this.withPlayer((player, done) => player.seek(Number(currentTime || 0), done), callback);
  }

  getStatus(callback) {
    this.withPlayer((player, done) => player.getStatus(done), callback);
  }
}

class ChromecastClient extends EventEmitter {
  constructor() {
    super();
    this.devices = [];
    this.devicesByName = new Map();
    this.bonjour = new Bonjour(undefined, (error) => this.warn(error));
    this.browser = this.bonjour.find({ type: 'googlecast', protocol: 'tcp' });
    this.browser.on('up', (service) => this.upsert(service));
    this.browser.on('srv-update', (service) => this.upsert(service));
    this.browser.on('txt-update', (service) => this.upsert(service));
    this.browser.on('down', (service) => this.remove(service));
    this.browser.on('error', (error) => this.warn(error));
  }

  warn(error) {
    if (this.listenerCount('warning')) this.emit('warning', error);
  }

  getServiceName(service = {}) {
    return service.fqdn || service.name || firstIpv4(service);
  }

  upsert(service = {}) {
    const name = this.getServiceName(service);
    const host = firstIpv4(service);
    if (!name || !host) return;
    const friendlyName = textValue(service.txt?.fn || service.txt?.n || service.name) || name;
    const existing = this.devicesByName.get(name);
    if (existing) {
      existing.host = host;
      existing.friendlyName = friendlyName;
      return;
    }
    const device = new ChromecastDevice({ name, friendlyName, host });
    this.devicesByName.set(name, device);
    this.devices.push(device);
    this.emit('device', device);
  }

  remove(service = {}) {
    const name = this.getServiceName(service);
    const device = this.devicesByName.get(name);
    if (!device) return;
    this.devicesByName.delete(name);
    this.devices = this.devices.filter((candidate) => candidate !== device);
  }

  update() {
    this.browser.update();
  }

  destroy() {
    this.browser.stop();
    this.bonjour.destroy();
  }
}

module.exports = ChromecastClient;
module.exports.toCastMedia = toCastMedia;
