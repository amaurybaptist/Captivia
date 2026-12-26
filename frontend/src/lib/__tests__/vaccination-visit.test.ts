import { barcodeBatch, visitToken } from '../vaccination-visit';

describe('vaccination visit', () => {
  it('accepts only a valid secret in the fragment', () => {
    expect(visitToken('#' + 'a'.repeat(64))).toBe('a'.repeat(64));
    expect(visitToken('#abc')).toBeNull();
    expect(visitToken('#' + 'a'.repeat(64) + '?data=abc')).toBeNull();
  });
  it('does not interpret an ordinary product number as a lot', () => {
    expect(barcodeBatch('5430001234567')).toBeNull();
    expect(barcodeBatch('(01)05430001234567(17)271231(10)LOT-123')).toBe('LOT-123');
    expect(barcodeBatch(']d201054300012345671727123110LOT-123')).toBe('LOT-123');
  });
});
