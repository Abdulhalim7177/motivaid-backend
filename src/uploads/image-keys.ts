/**
 * Blood-loss photos are stored at `users/<owner id>/blood-loss/<uuid>.<ext>`. The
 * owner is part of the key, set by the server from the signed-in user, so access
 * checks read it from the key itself. Rows refer to a photo as `upload:<key>`.
 */
const UUID = '[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';
const KEY = new RegExp(`^users/(${UUID})/blood-loss/(${UUID})\\.(jpg|png|webp|heic|avif)$`);

export const UPLOAD_REF_PREFIX = 'upload:';

export const imageKey = (ownerId: string, fileId: string, ext: string) => `users/${ownerId}/blood-loss/${fileId}.${ext}`;

/** The owner of a well-formed key, or null for anything else. */
export function imageKeyOwner(key: string): string | null {
  return KEY.exec(key)?.[1] ?? null;
}

/**
 * For a `blood_loss_image_uri` pushed by the app: null, or a reference to one of
 * the caller's own uploads. Device file paths are refused (the app uploads the
 * photo before pushing the row), so no path from one device reaches another.
 */
export function checkImageReference(value: unknown, userId: string): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'string' && value.startsWith(UPLOAD_REF_PREFIX) && imageKeyOwner(value.slice(UPLOAD_REF_PREFIX.length)) === userId) {
    return null;
  }
  return 'blood_loss_image_uri: must be one of your uploads (upload:<key>) or null';
}
