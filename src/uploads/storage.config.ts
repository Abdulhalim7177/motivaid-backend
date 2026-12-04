import { ConfigService } from '@nestjs/config';
import { LocalDisk, S3Disk, type StorageModuleOptions } from '@nestjs/storage';

/** The disk blood-loss photos go to: a local folder in development, S3 (or Lightsail object storage) in production. */
export function createStorageOptions(config: ConfigService): StorageModuleOptions {
  if (config.get('STORAGE_DRIVER') === 's3') {
    const bucket = config.get<string>('S3_BUCKET');
    if (!bucket) throw new Error('S3_BUCKET is required when STORAGE_DRIVER=s3');
    return {
      default: 'images',
      disks: {
        images: new S3Disk({
          bucket,
          region: config.get<string>('S3_REGION'),
          ...(config.get<string>('S3_ENDPOINT') && { endpoint: config.get<string>('S3_ENDPOINT') }),
          serverSideEncryption: 'AES256',
        }),
      },
    };
  }
  return { default: 'images', disks: { images: new LocalDisk({ root: config.getOrThrow<string>('STORAGE_LOCAL_ROOT') }) } };
}
