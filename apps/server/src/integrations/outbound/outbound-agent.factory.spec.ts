import { createServer, type Server } from 'node:http';
import { connect as netConnect, type AddressInfo, type Server as NetServer, type Socket } from 'node:net';
import { createServer as createTlsServer } from 'node:tls';
import { Agent, fetch } from 'undici';
import { OutboundAgentFactory } from './outbound-agent.factory';
import { OutboundUrlError, OutboundUrlGuard } from './outbound-url.guard';

describe('OutboundAgentFactory', () => {
  it('validates the URL through the guard and returns a releasable undici Agent', async () => {
    const validate = jest.fn().mockResolvedValue({ hostname: 'siem.example.com', address: '203.0.113.5', family: 4 });
    const factory = new OutboundAgentFactory({ validate } as any);

    const lease = await factory.lease('https://siem.example.com/ingest', { caCert: undefined, rejectUnauthorized: true });

    expect(validate).toHaveBeenCalledWith('https://siem.example.com/ingest', { publicOnly: undefined });
    expect(lease.dispatcher).toBeInstanceOf(Agent);
    await expect(lease.release()).resolves.toBeUndefined();
  });

  it('asks the guard for a public address when publicOnly is set', async () => {
    const validate = jest.fn().mockResolvedValue({ hostname: 'example.com', address: '93.184.216.34', family: 4 });
    const factory = new OutboundAgentFactory({ validate } as any);

    const lease = await factory.lease('https://example.com/', undefined, { publicOnly: true });

    expect(validate).toHaveBeenCalledWith('https://example.com/', { publicOnly: true });
    await lease.release();
  });

  it('propagates guard rejections', async () => {
    const validate = jest.fn().mockRejectedValue(new OutboundUrlError('Destination URL must use https'));
    const factory = new OutboundAgentFactory({ validate } as any);

    await expect(factory.lease('http://siem.example.com')).rejects.toThrow(OutboundUrlError);
  });
});

describe('OutboundAgentFactory via a proxy', () => {
  const ENV_KEYS = ['HTTP_PROXY', 'HTTPS_PROXY', 'NO_PROXY', 'http_proxy', 'https_proxy', 'no_proxy'];
  let savedEnv: Record<string, string | undefined>;
  let target: Server;
  let proxy: Server;
  let targetPort: number;
  let upstreamPort: number;
  let tunnels: string[];
  let tunnelSockets: Socket[];
  let hosts: string[];

  const listen = (server: NetServer) =>
    new Promise<number>((resolve) =>
      server.listen(0, '127.0.0.1', () => resolve((server.address() as AddressInfo).port)),
    );
  const close = (server: NetServer) =>
    new Promise<void>((resolve) => {
      (server as Server).closeAllConnections?.();
      server.close(() => resolve());
    });

  beforeEach(async () => {
    savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
    ENV_KEYS.forEach((key) => delete process.env[key]);

    hosts = [];
    target = createServer((req, res) => {
      hosts.push(req.headers.host ?? '');
      res.end('target');
    });
    targetPort = await listen(target);
    upstreamPort = targetPort;

    // Records each tunnel request, then connects it to the local target.
    tunnels = [];
    tunnelSockets = [];
    proxy = createServer();
    proxy.on('connect', (req, socket: Socket) => {
      tunnels.push(req.url ?? '');
      tunnelSockets.push(socket);
      const upstream = netConnect(upstreamPort, '127.0.0.1', () => {
        socket.write('HTTP/1.1 200 Connection Established\r\n\r\n');
        upstream.pipe(socket);
        socket.pipe(upstream);
      });
      upstream.on('error', () => socket.destroy());
      socket.on('error', () => upstream.destroy());
    });
    process.env.HTTP_PROXY = `http://127.0.0.1:${await listen(proxy)}`;
  });

  afterEach(async () => {
    ENV_KEYS.forEach((key) => {
      if (savedEnv[key] === undefined) delete process.env[key];
      else process.env[key] = savedEnv[key];
    });
    tunnelSockets.forEach((socket) => socket.destroy());
    await Promise.all([close(target), close(proxy)]);
  });

  const factoryPinnedTo = (address: string, family = 4) =>
    new OutboundAgentFactory({
      validate: jest.fn().mockResolvedValue({ hostname: 'unused', address, family }),
    } as any);

  it('tunnels to the pinned address and keeps the host name', async () => {
    const lease = await factoryPinnedTo('93.184.216.34').lease(`http://preview.test:${targetPort}/`, undefined, {
      viaProxy: true,
    });

    const res = await fetch(`http://preview.test:${targetPort}/`, { dispatcher: lease.dispatcher });

    expect(await res.text()).toBe('target');
    expect(tunnels).toEqual([`93.184.216.34:${targetPort}`]);
    expect(hosts).toEqual([`preview.test:${targetPort}`]);
    await lease.release();
  });

  it('tunnels to a pinned IPv6 address', async () => {
    const lease = await factoryPinnedTo('2606:2800:220:1::1', 6).lease(`http://preview.test:${targetPort}/`, undefined, {
      viaProxy: true,
    });

    const res = await fetch(`http://preview.test:${targetPort}/`, { dispatcher: lease.dispatcher });

    expect(await res.text()).toBe('target');
    expect(tunnels).toEqual([`[2606:2800:220:1::1]:${targetPort}`]);
    await lease.release();
  });

  it('keeps the host name in the TLS handshake', async () => {
    const serverNames: string[] = [];
    const tlsTarget = createTlsServer({
      SNICallback: (name, done) => {
        serverNames.push(name);
        done(new Error('no certificate'));
      },
    });
    upstreamPort = await listen(tlsTarget);
    const lease = await factoryPinnedTo('93.184.216.34').lease('https://preview.test/', undefined, { viaProxy: true });

    await expect(fetch('https://preview.test/', { dispatcher: lease.dispatcher })).rejects.toThrow();
    await lease.release();
    await close(tlsTarget);

    expect(tunnels).toEqual(['93.184.216.34:443']);
    expect(serverNames).toEqual(['preview.test']);
  });

  it('prefers an IPv4 address when the host has both', async () => {
    const guard = new OutboundUrlGuard(
      { isCloud: () => false, getAllowedPrivateNetworks: () => 'none' } as any,
      async () => [
        { address: '2606:2800:220:1::1', family: 6 },
        { address: '93.184.216.34', family: 4 },
      ],
    );
    const lease = await new OutboundAgentFactory(guard).lease(`http://preview.test:${targetPort}/`, undefined, {
      viaProxy: true,
    });

    await fetch(`http://preview.test:${targetPort}/`, { dispatcher: lease.dispatcher });

    expect(tunnels).toEqual([`93.184.216.34:${targetPort}`]);
    await lease.release();
  });

  it.each(['HTTP_PROXY', 'HTTPS_PROXY', 'http_proxy', 'https_proxy'])('refuses a SOCKS proxy in %s', async (key) => {
    process.env[key] = 'socks5://127.0.0.1:1080';

    await expect(
      factoryPinnedTo('93.184.216.34').lease('https://preview.test/', undefined, { viaProxy: true }),
    ).rejects.toThrow(OutboundUrlError);
  });

  it('connects directly to a host NO_PROXY skips', async () => {
    process.env.NO_PROXY = 'pinned.test';
    // 0.0.0.0 reaches the local target; 127.0.0.1 would skip the proxy without NO_PROXY.
    const lease = await factoryPinnedTo('0.0.0.0').lease(`http://pinned.test:${targetPort}/`, undefined, {
      viaProxy: true,
    });

    const res = await fetch(`http://pinned.test:${targetPort}/`, { dispatcher: lease.dispatcher });

    expect(await res.text()).toBe('target');
    expect(tunnels).toEqual([]);
    await lease.release();
  });

  it('ignores the proxy unless asked to', async () => {
    const lease = await factoryPinnedTo('127.0.0.1').lease(`http://pinned.test:${targetPort}/`);

    const res = await fetch(`http://pinned.test:${targetPort}/`, { dispatcher: lease.dispatcher });

    expect(await res.text()).toBe('target');
    expect(tunnels).toEqual([]);
    await lease.release();
  });
});
