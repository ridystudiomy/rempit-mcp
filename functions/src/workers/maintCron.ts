import { DeleteObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import * as admin from 'firebase-admin';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import { createR2Client } from '../config/r2';
import {
  META_APP_ID,
  META_APP_SECRET,
  R2_ACCESS_KEY_ID,
  R2_ACCOUNT_ID,
  R2_BUCKET_NAME,
  R2_SECRET_ACCESS_KEY,
  TIKTOK_CLIENT_KEY,
  TIKTOK_CLIENT_SECRET,
  TOKEN_ENCRYPTION_KEY,
} from '../config/secrets';
import { decryptToken, encryptToken } from '../crypto/tokenCrypto';
import { refreshTikTokToken } from '../platforms/tiktok';
import type { ConnectedAccount, ScheduledPost } from '../types/models';

const TEN_DAYS_MS = 10 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

export const maintCron = onSchedule(
  {
    schedule: '0 3 * * *',
    region: 'asia-southeast1',
    secrets: [
      TOKEN_ENCRYPTION_KEY,
      META_APP_ID,
      META_APP_SECRET,
      TIKTOK_CLIENT_KEY,
      TIKTOK_CLIENT_SECRET,
      R2_ACCOUNT_ID,
      R2_ACCESS_KEY_ID,
      R2_SECRET_ACCESS_KEY,
      R2_BUCKET_NAME,
    ],
  },
  async () => {
    const db = admin.firestore();
    const nowMs = Date.now();

    // 1. Refresh expiring tokens
    const accountsSnap = await db
      .collection('connected_accounts')
      .where('status', '==', 'active')
      .get();

    for (const doc of accountsSnap.docs) {
      const acc = doc.data() as ConnectedAccount;
      try {
        if (acc.platform === 'tiktok' && acc.encryptedRefreshToken) {
          const refreshed = await refreshTikTokToken({
            clientKey: TIKTOK_CLIENT_KEY.value().trim(),
            clientSecret: TIKTOK_CLIENT_SECRET.value().trim(),
            refreshToken: decryptToken(acc.encryptedRefreshToken),
          });
          await doc.ref.update({
            encryptedAccessToken: encryptToken(refreshed.accessToken),
            encryptedRefreshToken: encryptToken(refreshed.refreshToken),
            tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
              nowMs + refreshed.expiresInSeconds * 1000,
            ),
            updatedAt: admin.firestore.Timestamp.now(),
          });
        } else if (
          acc.platform === 'threads' &&
          acc.tokenExpiresAt.toMillis() < nowMs + TEN_DAYS_MS
        ) {
          const url = new URL('https://graph.threads.net/refresh_access_token');
          url.searchParams.set('grant_type', 'th_refresh_token');
          url.searchParams.set('access_token', decryptToken(acc.encryptedAccessToken));
          const res = await fetch(url);
          const json = (await res.json()) as { access_token?: string; expires_in?: number };
          if (res.ok && json.access_token) {
            await doc.ref.update({
              encryptedAccessToken: encryptToken(json.access_token),
              tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
                nowMs + (json.expires_in ?? 60 * 24 * 3600) * 1000,
              ),
              updatedAt: admin.firestore.Timestamp.now(),
            });
          }
        } else if (
          acc.platform === 'instagram' &&
          acc.tokenExpiresAt.toMillis() < nowMs + TEN_DAYS_MS
        ) {
          const url = new URL('https://graph.facebook.com/v21.0/oauth/access_token');
          url.searchParams.set('grant_type', 'fb_exchange_token');
          url.searchParams.set('client_id', META_APP_ID.value().trim());
          url.searchParams.set('client_secret', META_APP_SECRET.value().trim());
          url.searchParams.set('fb_exchange_token', decryptToken(acc.encryptedAccessToken));
          const res = await fetch(url);
          const json = (await res.json()) as { access_token?: string; expires_in?: number };
          if (res.ok && json.access_token) {
            await doc.ref.update({
              encryptedAccessToken: encryptToken(json.access_token),
              tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
                nowMs + (json.expires_in ?? 60 * 24 * 3600) * 1000,
              ),
              updatedAt: admin.firestore.Timestamp.now(),
            });
          }
        }
      } catch {
        await doc.ref.update({
          status: 'needs_reconnect',
          updatedAt: admin.firestore.Timestamp.now(),
        });
      }
    }

    // 2. Clean up R2 objects 24h after all targets are published
    const r2 = createR2Client();
    const bucket = R2_BUCKET_NAME.value().trim();
    const cutoff = admin.firestore.Timestamp.fromMillis(nowMs - ONE_DAY_MS);

    const publishedSnap = await db
      .collection('posts')
      .where('status', '==', 'published')
      .where('updatedAt', '<=', cutoff)
      .limit(50)
      .get();

    for (const doc of publishedSnap.docs) {
      const post = doc.data() as ScheduledPost & { mediaCleaned?: boolean };
      if (post.media?.r2Key && !post.mediaCleaned) {
        await r2.send(new DeleteObjectCommand({ Bucket: bucket, Key: post.media.r2Key }));
        await doc.ref.update({ mediaCleaned: true });
      }
    }

    // 3. Clean up orphaned R2 uploads older than 7 days
    const activePostsSnap = await db
      .collection('posts')
      .where('status', 'in', ['draft', 'queued', 'processing'])
      .get();
    const activeKeys = new Set(
      activePostsSnap.docs
        .map((d) => (d.data() as ScheduledPost).media?.r2Key)
        .filter((k): k is string => Boolean(k)),
    );

    const listRes = await r2.send(
      new ListObjectsV2Command({ Bucket: bucket, Prefix: 'uploads/' }),
    );
    for (const obj of listRes.Contents ?? []) {
      if (!obj.Key || !obj.LastModified) continue;
      if (nowMs - obj.LastModified.getTime() > SEVEN_DAYS_MS && !activeKeys.has(obj.Key)) {
        await r2.send(new DeleteObjectCommand({ Bucket: bucket, Key: obj.Key }));
      }
    }
  },
);
