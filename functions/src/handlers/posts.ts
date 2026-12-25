import { randomUUID } from 'node:crypto';
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import cors from 'cors';
import { ALLOWED_ORIGINS } from '../config/env';
import { MCP_API_KEY, OWNER_EMAIL_ALLOWLIST, OWNER_UID } from '../config/secrets';
import type {
  ConnectedAccount,
  Platform,
  PostMedia,
  PostTarget,
  ScheduledPost,
} from '../types/models';
import { authenticateRequest } from './auth';

const corsMiddleware = cors({ origin: ALLOWED_ORIGINS, credentials: true });

interface CreatePostBody {
  caption?: string;
  accountIds?: string[];
  scheduledAtIso?: string;
  timezone?: string;
  tiktokMode?: 'inbox_draft' | 'direct_post';
  platformOverrides?: Partial<Record<Platform, string>>;
  media?: PostMedia;
}

export const posts = onRequest(
  {
    region: 'asia-southeast1',
    secrets: [OWNER_EMAIL_ALLOWLIST, MCP_API_KEY, OWNER_UID],
  },
  (req, res) => {
    corsMiddleware(req, res, async () => {
      try {
        const auth = await authenticateRequest(req);
        const db = admin.firestore();
        const segments = req.path.split('/').filter(Boolean);

        // GET /posts
        if (req.method === 'GET' && segments.length === 0) {
          let query: admin.firestore.Query = db
            .collection('posts')
            .where('ownerUid', '==', auth.uid);

          const statusFilter = typeof req.query.status === 'string' ? req.query.status : '';
          if (statusFilter) {
            query = query.where('status', '==', statusFilter);
          }

          const snap = await query.orderBy('scheduledAt', 'desc').limit(50).get();
          const items = await Promise.all(
            snap.docs.map(async (doc) => {
              const p = doc.data() as ScheduledPost;
              const targetsSnap = await doc.ref.collection('targets').get();
              const targets = targetsSnap.docs.map((t) => t.data() as PostTarget);
              return {
                ...p,
                scheduledAt: p.scheduledAt.toDate().toISOString(),
                createdAt: p.createdAt.toDate().toISOString(),
                updatedAt: p.updatedAt.toDate().toISOString(),
                targets,
              };
            }),
          );

          res.status(200).json({ posts: items });
          return;
        }

        // GET /posts/:postId
        if (req.method === 'GET' && segments.length === 1) {
          const postId = segments[0];
          const postRef = db.collection('posts').doc(postId);
          const postSnap = await postRef.get();
          if (!postSnap.exists || (postSnap.data() as ScheduledPost).ownerUid !== auth.uid) {
            res.status(404).json({ error: 'Post not found' });
            return;
          }

          const targetsSnap = await postRef.collection('targets').get();
          const targets = targetsSnap.docs.map((d) => d.data() as PostTarget);
          const p = postSnap.data() as ScheduledPost;

          res.status(200).json({
            post: {
              ...p,
              scheduledAt: p.scheduledAt.toDate().toISOString(),
              createdAt: p.createdAt.toDate().toISOString(),
              updatedAt: p.updatedAt.toDate().toISOString(),
            },
            targets,
          });
          return;
        }

        // POST /posts
        if (req.method === 'POST' && segments.length === 0) {
          const body = (req.body ?? {}) as CreatePostBody;
          const caption = body.caption?.trim() ?? '';
          const accountIds = Array.isArray(body.accountIds) ? body.accountIds : [];
          const scheduledMs = Date.parse(body.scheduledAtIso ?? '');

          if (!caption) {
            res.status(400).json({ error: 'caption is required' });
            return;
          }
          if (accountIds.length === 0) {
            res.status(400).json({ error: 'At least one accountId is required' });
            return;
          }
          if (Number.isNaN(scheduledMs)) {
            res.status(400).json({ error: 'Valid scheduledAtIso is required' });
            return;
          }

          const accountDocs = await Promise.all(
            accountIds.map((id) => db.collection('connected_accounts').doc(id).get()),
          );

          const accountsList: ConnectedAccount[] = [];
          for (const doc of accountDocs) {
            if (!doc.exists) {
              res.status(404).json({ error: `Account not found: ${doc.id}` });
              return;
            }
            const acc = doc.data() as ConnectedAccount;
            if (acc.ownerUid !== auth.uid) {
              res.status(403).json({ error: `Forbidden account: ${doc.id}` });
              return;
            }
            accountsList.push(acc);
          }

          for (const acc of accountsList) {
            if (acc.platform === 'instagram') {
              if (!body.media) {
                res.status(400).json({ error: 'Instagram requires an image (JPEG) or video (MP4)' });
                return;
              }
              if (body.media.mimeType === 'image/png') {
                res.status(400).json({ error: 'Instagram does not support PNG images; use image/jpeg or video/mp4' });
                return;
              }
            }
            if (acc.platform === 'threads') {
              const threadsText = body.platformOverrides?.threads ?? caption;
              if (threadsText.length > 500) {
                res.status(400).json({ error: 'Threads caption exceeds 500 characters' });
                return;
              }
            }
          }

          const postId = randomUUID();
          const now = admin.firestore.Timestamp.now();
          const postRef = db.collection('posts').doc(postId);

          const postDoc: ScheduledPost = {
            id: postId,
            ownerUid: auth.uid,
            caption,
            ...(body.platformOverrides ? { platformOverrides: body.platformOverrides } : {}),
            ...(body.media ? { media: body.media } : {}),
            scheduledAt: admin.firestore.Timestamp.fromMillis(scheduledMs),
            timezone: body.timezone ?? 'Asia/Kuala_Lumpur',
            status: 'queued',
            createdAt: now,
            updatedAt: now,
          };

          const batch = db.batch();
          batch.set(postRef, postDoc);

          for (const acc of accountsList) {
            const target: PostTarget = {
              id: acc.id,
              accountId: acc.id,
              platform: acc.platform,
              status: 'queued',
              ...(acc.platform === 'tiktok'
                ? { tiktokMode: body.tiktokMode ?? 'inbox_draft' }
                : {}),
              attempts: 0,
            };
            batch.set(postRef.collection('targets').doc(acc.id), target);
          }

          await batch.commit();
          res.status(201).json({
            id: postId,
            status: 'queued',
            scheduledAt: postDoc.scheduledAt.toDate().toISOString(),
            targetCount: accountsList.length,
          });
          return;
        }

        // POST /posts/:postId/retry
        if (req.method === 'POST' && segments.length === 2 && segments[1] === 'retry') {
          const postId = segments[0];
          const postRef = db.collection('posts').doc(postId);
          const postSnap = await postRef.get();
          if (!postSnap.exists || (postSnap.data() as ScheduledPost).ownerUid !== auth.uid) {
            res.status(404).json({ error: 'Post not found' });
            return;
          }

          const failedTargets = await postRef
            .collection('targets')
            .where('status', '==', 'failed')
            .get();

          const batch = db.batch();
          for (const doc of failedTargets.docs) {
            batch.update(doc.ref, {
              status: 'queued',
              attempts: 0,
              lastError: admin.firestore.FieldValue.delete(),
              nextRetryAt: admin.firestore.FieldValue.delete(),
            });
          }
          batch.update(postRef, {
            status: 'queued',
            updatedAt: admin.firestore.Timestamp.now(),
          });
          await batch.commit();

          res.status(200).json({ retriedTargets: failedTargets.size });
          return;
        }

        // DELETE /posts/:postId
        if (req.method === 'DELETE' && segments.length === 1) {
          const postId = segments[0];
          const postRef = db.collection('posts').doc(postId);
          const postSnap = await postRef.get();
          if (!postSnap.exists || (postSnap.data() as ScheduledPost).ownerUid !== auth.uid) {
            res.status(404).json({ error: 'Post not found' });
            return;
          }

          const targetsSnap = await postRef.collection('targets').get();
          const batch = db.batch();
          for (const doc of targetsSnap.docs) {
            batch.delete(doc.ref);
          }
          batch.delete(postRef);
          await batch.commit();

          res.status(200).json({ deleted: postId });
          return;
        }

        res.status(405).json({ error: 'Method or route not allowed' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal error';
        res.status(message.startsWith('Unauthorized') ? 401 : 500).json({ error: message });
      }
    });
  },
);
