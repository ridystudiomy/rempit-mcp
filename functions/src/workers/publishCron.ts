import * as admin from 'firebase-admin';
import { onSchedule } from 'firebase-functions/v2/scheduler';
import {
  TIKTOK_CLIENT_KEY,
  TIKTOK_CLIENT_SECRET,
  TOKEN_ENCRYPTION_KEY,
} from '../config/secrets';
import { decryptToken, encryptToken } from '../crypto/tokenCrypto';
import { publishFacebookPagePost } from '../platforms/facebook';
import {
  checkInstagramContainerStatus,
  createInstagramContainer,
  publishInstagramContainer,
} from '../platforms/instagram';
import {
  checkThreadsContainerStatus,
  createThreadsContainer,
  publishThreadsContainer,
} from '../platforms/threads';
import {
  checkTikTokPublishStatus,
  initTikTokPublish,
  refreshTikTokToken,
} from '../platforms/tiktok';
import type { ConnectedAccount, PostTarget, ScheduledPost } from '../types/models';

const MAX_ATTEMPTS = 3;

async function ensureFreshAccessToken(
  db: admin.firestore.Firestore,
  account: ConnectedAccount,
): Promise<string> {
  const accessToken = decryptToken(account.encryptedAccessToken);
  const twoHoursMs = 2 * 60 * 60 * 1000;

  if (
    account.platform === 'tiktok' &&
    account.encryptedRefreshToken &&
    account.tokenExpiresAt.toMillis() < Date.now() + twoHoursMs
  ) {
    const refreshed = await refreshTikTokToken({
      clientKey: TIKTOK_CLIENT_KEY.value().trim(),
      clientSecret: TIKTOK_CLIENT_SECRET.value().trim(),
      refreshToken: decryptToken(account.encryptedRefreshToken),
    });

    await db
      .collection('connected_accounts')
      .doc(account.id)
      .update({
        encryptedAccessToken: encryptToken(refreshed.accessToken),
        encryptedRefreshToken: encryptToken(refreshed.refreshToken),
        tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
          Date.now() + refreshed.expiresInSeconds * 1000,
        ),
        status: 'active',
        updatedAt: admin.firestore.Timestamp.now(),
      });

    return refreshed.accessToken;
  }

  return accessToken;
}

export const publishCron = onSchedule(
  {
    schedule: '* * * * *',
    region: 'asia-southeast1',
    secrets: [TOKEN_ENCRYPTION_KEY, TIKTOK_CLIENT_KEY, TIKTOK_CLIENT_SECRET],
  },
  async () => {
    const db = admin.firestore();
    const now = admin.firestore.Timestamp.now();

    const dueSnap = await db
      .collection('posts')
      .where('status', 'in', ['queued', 'processing'])
      .where('scheduledAt', '<=', now)
      .limit(10)
      .get();

    for (const postDoc of dueSnap.docs) {
      const post = postDoc.data() as ScheduledPost;
      const targetsSnap = await postDoc.ref.collection('targets').get();

      for (const targetDoc of targetsSnap.docs) {
        const target = targetDoc.data() as PostTarget;
        if (target.status !== 'queued' && target.status !== 'polling') {
          continue;
        }
        if (target.nextRetryAt && target.nextRetryAt.toMillis() > Date.now()) {
          continue;
        }

        const wasPolling = target.status === 'polling';
        const locked = await db.runTransaction(async (tx) => {
          const freshSnap = await tx.get(targetDoc.ref);
          const fresh = freshSnap.data() as PostTarget | undefined;
          if (!fresh || (fresh.status !== 'queued' && fresh.status !== 'polling')) {
            return false;
          }
          if (fresh.status === 'queued') {
            tx.update(targetDoc.ref, { status: 'creating_container' });
          }
          return true;
        });

        if (!locked) continue;

        try {
          const accSnap = await db.collection('connected_accounts').doc(target.accountId).get();
          if (!accSnap.exists) {
            throw new Error(`Connected account not found: ${target.accountId}`);
          }
          const account = accSnap.data() as ConnectedAccount;
          const accessToken = await ensureFreshAccessToken(db, account);
          const caption = post.platformOverrides?.[target.platform] ?? post.caption;

          if (target.platform === 'facebook') {
            const { platformPostId } = await publishFacebookPagePost({
              pageId: account.externalAccountId,
              pageAccessToken: accessToken,
              caption,
              media: post.media,
            });
            await targetDoc.ref.update({
              status: 'published',
              platformPostId,
              publishedAt: admin.firestore.Timestamp.now(),
              lastError: admin.firestore.FieldValue.delete(),
            });
          } else if (target.platform === 'instagram') {
            if (!wasPolling || !target.containerId) {
              const { containerId } = await createInstagramContainer({
                igUserId: account.externalAccountId,
                accessToken,
                caption,
                media: post.media,
              });
              await targetDoc.ref.update({ status: 'polling', containerId });
            } else {
              const status = await checkInstagramContainerStatus({
                containerId: target.containerId,
                accessToken,
              });
              if (status.state === 'ERROR') {
                throw new Error(status.errorMessage ?? 'Instagram container error');
              }
              if (status.state === 'FINISHED') {
                const { platformPostId } = await publishInstagramContainer({
                  igUserId: account.externalAccountId,
                  containerId: target.containerId,
                  accessToken,
                });
                await targetDoc.ref.update({
                  status: 'published',
                  platformPostId,
                  publishedAt: admin.firestore.Timestamp.now(),
                  lastError: admin.firestore.FieldValue.delete(),
                });
              }
            }
          } else if (target.platform === 'threads') {
            if (!wasPolling || !target.containerId) {
              const { containerId } = await createThreadsContainer({
                threadsUserId: account.externalAccountId,
                accessToken,
                caption,
                media: post.media,
              });
              await targetDoc.ref.update({ status: 'polling', containerId });
            } else {
              const status = await checkThreadsContainerStatus({
                containerId: target.containerId,
                accessToken,
              });
              if (status.state === 'ERROR') {
                throw new Error(status.errorMessage ?? 'Threads container error');
              }
              if (status.state === 'FINISHED') {
                const { platformPostId } = await publishThreadsContainer({
                  threadsUserId: account.externalAccountId,
                  containerId: target.containerId,
                  accessToken,
                });
                await targetDoc.ref.update({
                  status: 'published',
                  platformPostId,
                  publishedAt: admin.firestore.Timestamp.now(),
                  lastError: admin.firestore.FieldValue.delete(),
                });
              }
            }
          } else if (target.platform === 'tiktok') {
            if (!wasPolling || !target.containerId) {
              const { publishId } = await initTikTokPublish({
                accessToken,
                mode: target.tiktokMode ?? 'inbox_draft',
                caption,
                media: post.media,
              });
              await targetDoc.ref.update({ status: 'polling', containerId: publishId });
            } else {
              const status = await checkTikTokPublishStatus({
                accessToken,
                publishId: target.containerId,
              });
              if (status.state === 'ERROR') {
                throw new Error(status.errorMessage ?? 'TikTok publish error');
              }
              if (status.state === 'FINISHED') {
                await targetDoc.ref.update({
                  status: 'published',
                  platformPostId: status.platformPostId ?? target.containerId,
                  publishedAt: admin.firestore.Timestamp.now(),
                  lastError: admin.firestore.FieldValue.delete(),
                });
              }
            }
          }
        } catch (err) {
          const attempts = (target.attempts ?? 0) + 1;
          const message = err instanceof Error ? err.message : 'Publish error';
          if (attempts >= MAX_ATTEMPTS) {
            await targetDoc.ref.update({
              status: 'failed',
              attempts,
              lastError: message,
            });
          } else {
            const backoffMs = Math.pow(2, attempts) * 60 * 1000;
            await targetDoc.ref.update({
              status: wasPolling && target.containerId ? 'polling' : 'queued',
              attempts,
              lastError: message,
              nextRetryAt: admin.firestore.Timestamp.fromMillis(Date.now() + backoffMs),
            });
          }
        }
      }

      // Recompute parent post status
      const updatedTargets = await postDoc.ref.collection('targets').get();
      const statuses = updatedTargets.docs.map((d) => (d.data() as PostTarget).status);
      const anyActive = statuses.some(
        (s) => s === 'queued' || s === 'creating_container' || s === 'polling',
      );
      const allPublished = statuses.length > 0 && statuses.every((s) => s === 'published');
      const allFailed = statuses.length > 0 && statuses.every((s) => s === 'failed');

      const nextStatus: ScheduledPost['status'] = anyActive
        ? 'processing'
        : allPublished
          ? 'published'
          : allFailed
            ? 'failed'
            : 'partial';

      await postDoc.ref.update({
        status: nextStatus,
        updatedAt: admin.firestore.Timestamp.now(),
      });
    }
  },
);
