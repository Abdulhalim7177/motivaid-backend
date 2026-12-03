import { z } from 'zod';
import { SYNC_TABLES } from './sync.tables.js';

export const MAX_CHANGES_PER_PUSH = 500;

const isoDate = z.iso.datetime({ offset: true }).transform((value) => new Date(value));

export const syncChangeSchema = z.object({
  table: z.enum([...SYNC_TABLES, 'profiles']),
  op: z.enum(['INSERT', 'UPDATE', 'DELETE']),
  record_id: z.uuid(),
  /** The row as the app stores it in SQLite (snake_case). Unknown columns are ignored. */
  data: z.record(z.string(), z.unknown()).optional(),
  /** When the change was made on the device, for tables whose rows carry no updated_at. */
  client_updated_at: isoDate.optional(),
});
export type SyncChange = z.infer<typeof syncChangeSchema>;

export const pushSchema = z.strictObject({
  changes: z.array(syncChangeSchema).min(1).max(MAX_CHANGES_PER_PUSH),
});
export type PushBody = z.infer<typeof pushSchema>;

export const pullQuerySchema = z.object({
  /** `next_since` from the previous pull; leave out for a first, full pull. */
  since: isoDate.optional(),
});
export type PullQuery = z.infer<typeof pullQuerySchema>;
