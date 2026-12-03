import { z } from 'zod';

/**
 * Column types for sync rows. The mobile app sends its SQLite rows as they
 * are: booleans as 0/1, JSON columns as text, timestamps as ISO strings or
 * SQLite's `YYYY-MM-DD HH:MM:SS` (UTC). These turn them into what Postgres
 * stores, and `serialize()` turns stored values back into what the app's
 * local upserts expect.
 */
export type ColumnKind = 'text' | 'int' | 'float' | 'bool' | 'timestamp' | 'json' | 'uuid';

export interface ColumnSpec {
  /** snake_case name in the API and in the app's SQLite. */
  column: string;
  /** Prisma field name. */
  field: string;
  kind: ColumnKind;
  /** Must be present and non-null on every write. */
  required?: boolean;
  /** The Postgres column is NOT NULL with a default: a null from the app means "leave the default". */
  notNull?: boolean;
  /** Validator for the value after conversion. */
  schema: z.ZodType;
}

const SQLITE_DATETIME = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}(\.\d+)?$/;

const toNumber = (value: unknown) =>
  typeof value === 'string' && value.trim() !== '' && !Number.isNaN(Number(value)) ? Number(value) : value;

const toBool = (value: unknown) => {
  if (value === 1 || value === '1' || value === 'true') return true;
  if (value === 0 || value === '0' || value === 'false') return false;
  return value;
};

const toDate = (value: unknown) => {
  if (value instanceof Date || value === null || value === undefined) return value;
  if (typeof value === 'string') {
    const iso = SQLITE_DATETIME.test(value) ? `${value.replace(' ', 'T')}Z` : value;
    const date = new Date(iso);
    return Number.isNaN(date.getTime()) ? value : date;
  }
  if (typeof value === 'number') return new Date(value);
  return value;
};

const toJson = (value: unknown) => {
  if (typeof value !== 'string') return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

const base: Record<ColumnKind, (opts: { max?: number; min?: number; maxValue?: number }) => z.ZodType> = {
  text: ({ max = 2000 }) => z.string().max(max),
  uuid: () => z.uuid(),
  int: ({ min, maxValue }) => {
    let schema = z.number().int();
    if (min !== undefined) schema = schema.min(min);
    if (maxValue !== undefined) schema = schema.max(maxValue);
    return z.preprocess(toNumber, schema);
  },
  float: ({ min, maxValue }) => {
    let schema = z.number().finite();
    if (min !== undefined) schema = schema.min(min);
    if (maxValue !== undefined) schema = schema.max(maxValue);
    return z.preprocess(toNumber, schema);
  },
  bool: () => z.preprocess(toBool, z.boolean()),
  timestamp: () => z.preprocess(toDate, z.date()),
  json: () => z.preprocess(toJson, z.union([z.array(z.unknown()), z.record(z.string(), z.unknown())])),
};

export interface ColumnOptions {
  required?: boolean;
  notNull?: boolean;
  max?: number;
  min?: number;
  maxValue?: number;
}

export function col(column: string, field: string, kind: ColumnKind, options: ColumnOptions = {}): ColumnSpec {
  const inner = base[kind](options);
  return {
    column,
    field,
    kind,
    required: options.required,
    notNull: options.notNull,
    schema: options.required ? inner : inner.nullable().optional(),
  };
}

/** Builds the validator for a whole row: unknown columns (is_synced, local_only, ...) are dropped. */
export function rowSchema(columns: ColumnSpec[]) {
  return z.object(Object.fromEntries(columns.map((c) => [c.column, c.schema])));
}

/** Validated row → Prisma data. Leaves out what the app didn't send, and nulls on NOT NULL columns. */
export function toPrismaData(columns: ColumnSpec[], row: Record<string, unknown>) {
  const data: Record<string, unknown> = {};
  for (const c of columns) {
    const value = row[c.column];
    if (value === undefined) continue;
    if (value === null && (c.notNull || c.required)) continue;
    data[c.field] = value;
  }
  return data;
}

/** Stored record → the snake_case row the app's local upserts read. */
export function serialize(columns: ColumnSpec[], record: Record<string, unknown>) {
  const row: Record<string, unknown> = {};
  for (const c of columns) {
    const value = record[c.field];
    row[c.column] = value instanceof Date ? value.toISOString() : (value ?? null);
  }
  return row;
}
