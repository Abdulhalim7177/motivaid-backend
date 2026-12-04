import { randomUUID } from 'node:crypto';
import {
  BadRequestException,
  Controller,
  ForbiddenException,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { CurrentUser } from '@nestjs/authentication';
import { FileInterceptor } from '@nestjs/platform-express';
import { InjectDisk, serveFile, uploadToDisk, type StorageDisk, type StoredUpload } from '@nestjs/storage';
import { Throttle } from '@nestjs/throttler';
import { ApiBearerAuth, ApiConsumes, ApiCreatedResponse, ApiOkResponse, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthUser } from '../users/user.types.js';
import { imageKey, imageKeyOwner, UPLOAD_REF_PREFIX } from './image-keys.js';
import { UploadsService } from './uploads.service.js';

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/avif'];
const EXTENSION: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'image/avif': 'avif',
};

/** Blood-loss photos from the AI estimation screen. */
@ApiTags('uploads')
@ApiBearerAuth()
@Controller('uploads/blood-loss')
export class UploadsController {
  constructor(
    @InjectDisk('images') private readonly images: StorageDisk,
    private readonly uploads: UploadsService,
  ) {}

  @Post()
  @HttpCode(201)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  @ApiConsumes('multipart/form-data')
  @ApiCreatedResponse({ description: 'Stored; put `ref` in vital_signs.blood_loss_image_uri' })
  @UseInterceptors(
    FileInterceptor('image', {
      // The type is detected from the bytes (never the client's claim) before anything is written.
      storage: uploadToDisk({
        disk: 'images',
        contentTypes: IMAGE_TYPES,
        key: (file, req: { user: AuthUser }) => imageKey(req.user.id, randomUUID(), EXTENSION[file.contentType ?? ''] ?? 'jpg'),
      }),
      limits: { fileSize: MAX_IMAGE_BYTES, files: 1 },
    }),
  )
  upload(@UploadedFile() file: StoredUpload | undefined) {
    if (!file) throw new BadRequestException('Send the photo as multipart field "image"');
    return { key: file.key, ref: `${UPLOAD_REF_PREFIX}${file.key}`, content_type: file.contentType, size: file.size };
  }

  @Get(':ownerId/:file')
  @ApiOkResponse({ description: 'The photo, to its owner, an admin, or a supervisor of the owner\'s facility' })
  async get(
    @CurrentUser() user: AuthUser,
    @Param('ownerId', { schema: z.uuid() }) ownerId: string,
    @Param('file', { schema: z.string().max(60) }) file: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    const key = `users/${ownerId}/blood-loss/${file}`;
    if (imageKeyOwner(key) !== ownerId) throw new BadRequestException('Not a photo key');
    if (!(await this.uploads.canView(user, ownerId))) throw new ForbiddenException();
    return serveFile(this.images, key, { req, res, disposition: 'inline', cacheControl: 'private, max-age=86400' });
  }
}
