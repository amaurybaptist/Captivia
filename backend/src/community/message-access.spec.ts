import { messageAccess } from './message-access';

describe('messageAccess', () => {
  it.each([
    ['EVERYONE', false, 'request'],
    ['EVERYONE', true, 'open'],
    ['FOLLOWING', false, 'closed'],
    ['FOLLOWING', true, 'open'],
    ['NOBODY', false, 'closed'],
    ['NOBODY', true, 'closed'],
  ] as const)('%s, suivi %s : %s', (policy, follows, expected) => {
    expect(messageAccess(policy, follows)).toBe(expected);
  });
});
