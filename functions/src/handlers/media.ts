import { randomUUID } from 'node:crypto';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { onRequest } from 'firebase-functions/v2/https';
import cors from 'cors';
import {
  ALLOWED_IMAGE_MIMES,
  ALLOWED_ORIGINS,
  ALLOWED_VIDEO_MIMES,
  MAX_IMAGE_BYTES,
  MAX_VIDEO_BYTES,
} from '../config/env';
import { createR2Client } from '../config/r2';
import {
  MCP_API_KEY,
  OWNER_EMAIL_ALLOWLIST,
  OWNER_UID,
  R2_ACCESS_KEY_ID,
  R2_ACCOUNT_ID,
  R2_BUCKET_NAME,
  R2_PUBLIC_BASE_URL,
  R2_SECRET_ACCESS_KEY,
} from '../config/secrets';
import { authenticateRequest } from './auth';

const corsMiddleware = cors({ origin: ALLOWED_ORIGINS, credentials: true });

interface GetUploadUrlBody {
  filename?: string;
  mimeType?: string;
  sizeBytes?: number;
}

const MIME_TO_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'video/mp4': 'mp4',
};

export const getUploadUrl = onRequest(
  {
    region: 'asia-southeast1',
    secrets: [
      R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME,
      R2_PUBLIC_BASE_URL,
      OWNER_EMAIL_ALLOWLIST,
      MCP_API_KEY,
      OWNER_UID,
    ],
  },
  (req, res) => {
    corsMiddleware(req, res, async () => {
      if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
      }

      try {
        const auth = await authenticateRequest(req);
        const body = (req.body ?? {}) as GetUploadUrlBody;
        const mimeType = body.mimeType?.trim() ?? '';
        const sizeBytes = Number(body.sizeBytes ?? 0);

        const isImage = ALLOWED_IMAGE_MIMES.has(mimeType);
        const isVideo = ALLOWED_VIDEO_MIMES.has(mimeType);

        if (!isImage && !isVideo) {
          res.status(400).json({ error: 'Unsupported mimeType. Allowed: image/jpeg, image/png, video/mp4' });
          return;
        }

        if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
          res.status(400).json({ error: 'sizeBytes must be a positive number' });
          return;
        }

        const maxBytes = isImage ? MAX_IMAGE_BYTES : MAX_VIDEO_BYTES;
        if (sizeBytes > maxBytes) {
          res.status(400).json({ error: `File exceeds limit (${maxBytes} bytes)` });
          return;
        }

        const ext = MIME_TO_EXT[mimeType];
        const r2Key = `uploads/${auth.uid}/${Date.now()}-${randomUUID()}.${ext}`;
        const bucket = R2_BUCKET_NAME.value().trim();
        const publicBase = R2_PUBLIC_BASE_URL.value().trim().replace(/\/+$/, '');

        const client = createR2Client();
        const command = new PutObjectCommand({
          Bucket: bucket,
          Key: r2Key,
          ContentType: mimeType,
          ContentLength: sizeBytes,
        });

        const uploadUrl = await getSignedUrl(client, command, { expiresIn: 300 });
        res.status(200).json({
          uploadUrl,
          r2Key,
          publicUrl: `${publicBase}/${r2Key}`,
          expiresInSeconds: 300,
        });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal error';
        const status = message.startsWith('Unauthorized')
          ? 401
          : message.startsWith('Forbidden')
            ? 403
            : 500;
        res.status(status).json({ error: message });
      }
    });
  },
);
