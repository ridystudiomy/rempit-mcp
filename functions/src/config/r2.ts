import { S3Client } from '@aws-sdk/client-s3';
import {
  R2_ACCESS_KEY_ID,
  R2_ACCOUNT_ID,
  R2_SECRET_ACCESS_KEY,
} from './secrets';

export function createR2Client(): S3Client {
  const accountId = R2_ACCOUNT_ID.value().trim();
  const accessKeyId = R2_ACCESS_KEY_ID.value().trim();
  const secretAccessKey = R2_SECRET_ACCESS_KEY.value().trim();

  return new S3Client({
    region: 'auto',
    endpoint: `https://${accountId}.r2.cloudflarestorage.com`,
    credentials: {
      accessKeyId,
      secretAccessKey,
    },
  });
}
