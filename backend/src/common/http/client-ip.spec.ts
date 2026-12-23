import { Logger } from '@nestjs/common';
import { clientIp, clientRateLimitKey, isPrivateAddress } from './client-ip';

type Req = Parameters<typeof clientIp>[0];

function req(
  headers: Record<string, string | string[]>,
  { ip = '172.71.0.9', peer = '10.0.0.4' } = {},
): Req {
  return { headers, ip, socket: { remoteAddress: peer } } as unknown as Req;
}

describe('clientIp', () => {
  const previous = process.env.CLIENT_IP_HEADER;
  beforeEach(() => {
    process.env.CLIENT_IP_HEADER = 'cf-connecting-ip';
  });
  afterAll(() => {
    if (previous === undefined) delete process.env.CLIENT_IP_HEADER;
    else process.env.CLIENT_IP_HEADER = previous;
  });

  it('derrière Cloudflare et Render : l’adresse du visiteur, pas celle du nœud', () => {
    expect(
      clientIp(
        req({
          'cf-connecting-ip': '203.0.113.7',
          'x-forwarded-for': '203.0.113.7, 172.71.0.9',
        }),
      ),
    ).toBe('203.0.113.7');
  });

  it('variable absente : l’en-tête, forgeable, est ignoré', () => {
    delete process.env.CLIENT_IP_HEADER;
    expect(clientIp(req({ 'cf-connecting-ip': '203.0.113.7' }))).toBe(
      '172.71.0.9',
    );
  });

  it('un autre en-tête que celui de Cloudflare n’est jamais accepté', () => {
    process.env.CLIENT_IP_HEADER = 'x-forwarded-for';
    expect(clientIp(req({ 'x-forwarded-for': '203.0.113.7' }))).toBe(
      '172.71.0.9',
    );
  });

  it('X-Forwarded-For et True-Client-IP forgés : sans effet', () => {
    expect(
      clientIp(
        req({
          'cf-connecting-ip': '203.0.113.7',
          'true-client-ip': '198.51.100.1',
          'x-forwarded-for': '198.51.100.2, 203.0.113.7, 172.71.0.9',
        }),
      ),
    ).toBe('203.0.113.7');
  });

  it.each(['', 'inconnu', '203.0.113.7, 198.51.100.1', '203.0.113.7:443'])(
    'valeur illisible %p : repli sur request.ip',
    (value) => {
      expect(clientIp(req({ 'cf-connecting-ip': value }))).toBe('172.71.0.9');
    },
  );

  it('API jointe directement depuis Internet : en-tête ignoré et signalé une fois', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation();
    const direct = () =>
      clientIp(
        req(
          { 'cf-connecting-ip': '203.0.113.7' },
          { ip: '198.51.100.9', peer: '198.51.100.9' },
        ),
      );
    expect(direct()).toBe('198.51.100.9');
    expect(direct()).toBe('198.51.100.9');
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it('sans adresse connue : clé commune « unknown »', () => {
    expect(
      clientRateLimitKey({ headers: {}, socket: {} } as unknown as Req),
    ).toBe('unknown');
  });
});

describe('clientRateLimitKey', () => {
  const key = (ip: string) => clientRateLimitKey(req({}, { ip }));

  it('regroupe une IPv6 par préfixe /64', () => {
    expect(key('2001:db8:1:2:aaaa::1')).toBe('2001:db8:1:2::/64');
    expect(key('2001:0db8:0001:0002:ffff:ffff:ffff:ffff')).toBe(
      '2001:db8:1:2::/64',
    );
    expect(key('2001:db8:1:3::1')).not.toBe(key('2001:db8:1:2::1'));
    expect(key('2001:db8::1')).toBe('2001:db8:0:0::/64');
  });

  it('garde une IPv4, encapsulée ou non', () => {
    expect(key('203.0.113.7')).toBe('203.0.113.7');
    expect(key('::ffff:203.0.113.7')).toBe('203.0.113.7');
  });
});

describe('isPrivateAddress', () => {
  it.each([
    '10.1.2.3',
    '127.0.0.1',
    '172.16.0.1',
    '172.31.255.1',
    '192.168.1.1',
    '100.64.0.1',
    '169.254.1.1',
    '::1',
    '::ffff:10.0.0.1',
    'fd00::1',
    'fe80::1',
  ])('%s : privé', (ip) => expect(isPrivateAddress(ip)).toBe(true));

  it.each([
    '203.0.113.7',
    '172.32.0.1',
    '100.128.0.1',
    '2606:4700::1',
    '',
    'x',
  ])('%s : public ou inconnu', (ip) =>
    expect(isPrivateAddress(ip)).toBe(false),
  );
});
