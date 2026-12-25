import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import cors from 'cors';
import { ALLOWED_ORIGINS } from '../config/env';
import { MCP_API_KEY, OWNER_EMAIL_ALLOWLIST, OWNER_UID } from '../config/secrets';
import type { ConnectedAccount } from '../types/models';
import { authenticateRequest } from './auth';

const corsMiddleware = cors({ origin: ALLOWED_ORIGINS, credentials: true });

export const accounts = onRequest(
  {
    region: 'asia-southeast1',
    secrets: [OWNER_EMAIL_ALLOWLIST, MCP_API_KEY, OWNER_UID],
  },
  (req, res) => {
    corsMiddleware(req, res, async () => {
      try {
        const auth = await authenticateRequest(req);
        const db = admin.firestore();

        if (req.method === 'GET') {
          const snap = await db
            .collection('connected_accounts')
            .where('ownerUid', '==', auth.uid)
            .get();

          const items = snap.docs.map((doc) => {
            const data = doc.data() as ConnectedAccount;
            return {
              id: data.id,
              platform: data.platform,
              externalAccountId: data.externalAccountId,
              displayName: data.displayName,
              avatarUrl: data.avatarUrl ?? '',
              status: data.status,
              tokenExpiresAt: data.tokenExpiresAt.toDate().toISOString(),
              updatedAt: data.updatedAt.toDate().toISOString(),
            };
          });

          res.status(200).json({ accounts: items });
          return;
        }

        if (req.method === 'DELETE') {
          const accountId = req.path.replace(/^\/+/, '').trim();
          if (!accountId) {
            res.status(400).json({ error: 'Missing accountId in path' });
            return;
          }
          const ref = db.collection('connected_accounts').doc(accountId);
          const snap = await ref.get();
          if (!snap.exists || (snap.data() as ConnectedAccount).ownerUid !== auth.uid) {
            res.status(404).json({ error: 'Account not found' });
            return;
          }
          await ref.delete();
          res.status(200).json({ deleted: accountId });
          return;
        }

        res.status(405).json({ error: 'Method not allowed' });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal error';
        res.status(message.startsWith('Unauthorized') ? 401 : 500).json({ error: message });
      }
    });
  },
);
