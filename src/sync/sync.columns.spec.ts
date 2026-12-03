import { col, rowSchema, serialize, toPrismaData } from './sync.columns.js';

const columns = [
  col('flag', 'flag', 'bool', { notNull: true }),
  col('count', 'count', 'int', { min: 0, maxValue: 10 }),
  col('when', 'when', 'timestamp'),
  col('extra', 'extra', 'json'),
  col('name', 'name', 'text', { max: 5 }),
];
const schema = rowSchema(columns);

describe('sync column conversion', () => {
  it('reads SQLite values: 0/1 booleans, numeric strings, SQLite datetimes, JSON text', () => {
    const row = schema.parse({ flag: 1, count: '3', when: '2026-12-03 10:00:00', extra: '["a"]', is_synced: 0 });
    expect(row).toEqual({ flag: true, count: 3, when: new Date('2026-12-03T10:00:00Z'), extra: ['a'] });
  });

  it('rejects out-of-range and malformed values', () => {
    expect(schema.safeParse({ count: 11 }).success).toBe(false);
    expect(schema.safeParse({ when: 'not a date' }).success).toBe(false);
    expect(schema.safeParse({ name: 'too long' }).success).toBe(false);
    expect(schema.safeParse({ flag: 2 }).success).toBe(false);
  });

  it('drops nulls on NOT NULL columns and leaves out what was not sent', () => {
    expect(toPrismaData(columns, { flag: null, count: null })).toEqual({ count: null });
  });

  it('serializes stored values back to the snake_case row', () => {
    expect(serialize(columns, { flag: false, when: new Date('2026-12-03T10:00:00Z') })).toEqual({
      flag: false,
      count: null,
      when: '2026-12-03T10:00:00.000Z',
      extra: null,
      name: null,
    });
  });
});
