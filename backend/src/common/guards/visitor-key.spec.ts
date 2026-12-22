import { visitorKey } from './rate-limit.guard';

describe('visitorKey', () => {
  it('compte un réseau IPv6 /64 pour un seul visiteur', () => {
    const key = visitorKey('2001:db8:1:2:aaaa::1');
    expect(visitorKey('2001:0db8:0001:0002:bbbb:cccc:dddd:eeee')).toBe(key);
    expect(visitorKey('2001:db8:1:3::1')).not.toBe(key);
    expect(visitorKey('2001:db8::1')).toBe('2001:db8:0:0::/64');
    expect(visitorKey('::1')).toBe('0:0:0:0::/64');
  });

  it('garde une adresse IPv4 entière, même notée en IPv6', () => {
    expect(visitorKey('203.0.113.7')).toBe('203.0.113.7');
    expect(visitorKey('::ffff:203.0.113.7')).toBe('203.0.113.7');
    expect(visitorKey('unknown')).toBe('unknown');
  });
});
