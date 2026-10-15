import {
  contactBatchId,
  importDigest,
  normalizeContactRows,
} from './contact-import.plan';

describe('contact import normalization', () => {
  it('preserves phone identifiers and normalizes reviewed optional strings', () => {
    const [row] = normalizeContactRows([
      {
        row: 2,
        values: {
          phone: ' 0012345678 ',
          fullName: ' Kumari ',
          email: ' K@EXAMPLE.TEST ',
          address: ' ',
          branchId: '',
        },
      },
    ]);
    expect(row.errors).toEqual([]);
    expect(row.contact).toMatchObject({
      phone: '0012345678',
      fullName: 'Kumari',
      email: 'k@example.test',
      address: null,
      branchId: null,
    });
  });
  it('retains every invalid row and rejects unknown financial fields', () => {
    const rows = normalizeContactRows([
      { row: 2, values: { fullName: '', phone: '1e10' } },
      {
        row: 3,
        values: { fullName: 'Name', phone: '1234567890', openingBalance: 100 },
      },
      { row: 4, values: { fullName: 'Name', phone: 1234567890 } },
      {
        row: 5,
        values: { fullName: 'Name', phone: '1234567890', address: '\0' },
      },
    ]);
    expect(rows).toHaveLength(4);
    expect(rows.every((row) => row.errors.length && row.contact === null)).toBe(
      true,
    );
    expect(rows[1].errors.join()).toContain('financial');
  });
  it('rejects duplicate row identifiers instead of dropping or overwriting rows', () => {
    expect(
      normalizeContactRows(
        [2, 2].map((row) => ({
          row,
          values: { fullName: 'A', phone: '1234567890' },
        })),
      ).every((row) => row.errors.includes('Row numbers must be unique.')),
    ).toBe(true);
  });
  it('makes canonical source identity stable across restart and property order, but isolates actors/organizations', () => {
    const first = normalizeContactRows([
      { row: 2, values: { fullName: 'A', phone: '1234567890', email: '' } },
    ]);
    const second = normalizeContactRows([
      { row: 2, values: { phone: '1234567890', fullName: ' A ' } },
    ]);
    expect(importDigest(first)).toBe(importDigest(second));
    const batch = contactBatchId('org', 'actor', importDigest(first));
    expect(batch).toMatch(/^[a-f0-9-]{14}5[a-f0-9-]{21}$/);
    expect(batch).toBe(contactBatchId('org', 'actor', importDigest(second)));
    expect(batch).not.toBe(
      contactBatchId('other', 'actor', importDigest(first)),
    );
    expect(batch).not.toBe(contactBatchId('org', 'other', importDigest(first)));
  });
});
