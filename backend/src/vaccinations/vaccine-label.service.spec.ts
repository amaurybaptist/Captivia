import { extractPrintedBatch } from './vaccine-label.service';

describe('label OCR batch extraction', () => {
  it.each([
    'LOT: AB12345',
    'Batch no. AB12345',
    'Lote AB12345',
    'Charge AB12345',
  ])('recognizes explicit batch %s', (input) => {
    expect(extractPrintedBatch(input)).toBe('AB12345');
  });
  it('does not infer a lot from the GTIN or expiry date', () => {
    expect(
      extractPrintedBatch('GTIN 05430001234567\nEXP 2027-01-01'),
    ).toBeNull();
    expect(extractPrintedBatch('LOT: X123\nLOT: Y456')).toBeNull();
  });
});
