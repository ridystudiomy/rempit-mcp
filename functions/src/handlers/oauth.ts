import { createHash, randomBytes, randomUUID } from 'node:crypto';
import * as admin from 'firebase-admin';
import { onRequest } from 'firebase-functions/v2/https';
import cors from 'cors';
import { ALLOWED_ORIGINS } from '../config/env';
import {
  MCP_API_KEY,
  META_APP_ID,
  META_APP_SECRET,
  OWNER_EMAIL_ALLOWLIST,
  OWNER_UID,
  THREADS_APP_ID,
  THREADS_APP_SECRET,
  TIKTOK_CLIENT_KEY,
  TIKTOK_CLIENT_SECRET,
  TOKEN_ENCRYPTION_KEY,
} from '../config/secrets';
import { encryptToken } from '../crypto/tokenCrypto';
import { authenticateRequest } from './auth';

const corsMiddleware = cors({ origin: ALLOWED_ORIGINS, credentials: true });
const GRAPH_BASE = 'https://graph.facebook.com/v21.0';
const THREADS_BASE = 'https://graph.threads.net';
const TIKTOK_API = 'https://open.tiktokapis.com/v2';

type OAuthPlatform = 'meta' | 'threads' | 'tiktok';

function isAllowedRedirect(urlStr: string): boolean {
  try {
    const parsed = new URL(urlStr);
    const origin = parsed.origin;
    return ALLOWED_ORIGINS.some((allowed) =>
      typeof allowed === 'string' ? allowed === origin : allowed.test(origin),
    );
  } catch {
    return false;
  }
}

function getCallbackUrl(req: { get(name: string): string | undefined; protocol: string }): string {
  const host = req.get('x-forwarded-host') ?? req.get('host') ?? '';
  const proto = req.get('x-forwarded-proto') ?? req.protocol ?? 'https';
  return `${proto}://${host}/oauthCallback`;
}

function generatePkce(): { codeVerifier: string; codeChallenge: string } {
  const codeVerifier = randomBytes(32).toString('base64url');
  const codeChallenge = createHash('sha256').update(codeVerifier).digest('base64url');
  return { codeVerifier, codeChallenge };
}

export const oauthStart = onRequest(
  {
    region: 'asia-southeast1',
    secrets: [
      META_APP_ID,
      THREADS_APP_ID,
      TIKTOK_CLIENT_KEY,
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
        const body = (req.body ?? {}) as {
          platform?: OAuthPlatform;
          webRedirectUrl?: string;
        };
        const platform = body.platform;
        const webRedirectUrl = body.webRedirectUrl ?? 'http://localhost:5173/accounts';

        if (platform !== 'meta' && platform !== 'threads' && platform !== 'tiktok') {
          res.status(400).json({ error: 'platform must be "meta", "threads", or "tiktok"' });
          return;
        }
        if (!isAllowedRedirect(webRedirectUrl)) {
          res.status(400).json({ error: 'Invalid webRedirectUrl origin' });
          return;
        }

        const state = randomUUID();
        const callbackUrl = getCallbackUrl(req);
        const db = admin.firestore();
        const pkce = platform === 'tiktok' ? generatePkce() : undefined;

        await db.collection('oauth_states').doc(state).set({
          ownerUid: auth.uid,
          platform,
          webRedirectUrl,
          callbackUrl,
          ...(pkce ? { codeVerifier: pkce.codeVerifier } : {}),
          expiresAt: admin.firestore.Timestamp.fromMillis(Date.now() + 10 * 60 * 1000),
        });

        let authUrl: string;
        if (platform === 'meta') {
          const url = new URL('https://www.facebook.com/v21.0/dialog/oauth');
          url.searchParams.set('client_id', META_APP_ID.value().trim());
          url.searchParams.set('redirect_uri', callbackUrl);
          url.searchParams.set('state', state);
          url.searchParams.set(
            'scope',
            'pages_show_list,pages_read_engagement,pages_manage_posts,instagram_basic,instagram_content_publish,business_management',
          );
          authUrl = url.toString();
        } else if (platform === 'threads') {
          const url = new URL('https://threads.net/oauth/authorize');
          url.searchParams.set('client_id', THREADS_APP_ID.value().trim());
          url.searchParams.set('redirect_uri', callbackUrl);
          url.searchParams.set('state', state);
          url.searchParams.set('response_type', 'code');
          url.searchParams.set('scope', 'threads_basic,threads_content_publish');
          authUrl = url.toString();
        } else {
          const url = new URL('https://www.tiktok.com/v2/auth/authorize/');
          url.searchParams.set('client_key', TIKTOK_CLIENT_KEY.value().trim());
          url.searchParams.set('redirect_uri', callbackUrl);
          url.searchParams.set('state', state);
          url.searchParams.set('response_type', 'code');
          url.searchParams.set('scope', 'user.info.basic,video.upload');
          url.searchParams.set('code_challenge', pkce!.codeChallenge);
          url.searchParams.set('code_challenge_method', 'S256');
          authUrl = url.toString();
        }

        res.status(200).json({ authUrl });
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Internal error';
        res.status(message.startsWith('Unauthorized') ? 401 : 500).json({ error: message });
      }
    });
  },
);

export const oauthCallback = onRequest(
  {
    region: 'asia-southeast1',
    secrets: [
      META_APP_ID,
      META_APP_SECRET,
      THREADS_APP_ID,
      THREADS_APP_SECRET,
      TIKTOK_CLIENT_KEY,
      TIKTOK_CLIENT_SECRET,
      TOKEN_ENCRYPTION_KEY,
    ],
  },
  async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';

    if (!code || !state) {
      res.status(400).send('Missing code or state');
      return;
    }

    const db = admin.firestore();
    const stateRef = db.collection('oauth_states').doc(state);

    try {
      const stateDoc = await db.runTransaction(async (tx) => {
        const snap = await tx.get(stateRef);
        if (!snap.exists) {
          return null;
        }
        tx.delete(stateRef);
        return snap.data() as {
          ownerUid: string;
          platform: OAuthPlatform;
          webRedirectUrl: string;
          callbackUrl: string;
          codeVerifier?: string;
          expiresAt: admin.firestore.Timestamp;
        };
      });

      if (!stateDoc || stateDoc.expiresAt.toMillis() < Date.now()) {
        res.status(400).send('Invalid or expired OAuth state');
        return;
      }

      const now = admin.firestore.Timestamp.now();

      if (stateDoc.platform === 'meta') {
        const appId = META_APP_ID.value().trim();
        const appSecret = META_APP_SECRET.value().trim();

        const tokenUrl = new URL(`${GRAPH_BASE}/oauth/access_token`);
        tokenUrl.searchParams.set('client_id', appId);
        tokenUrl.searchParams.set('client_secret', appSecret);
        tokenUrl.searchParams.set('redirect_uri', stateDoc.callbackUrl);
        tokenUrl.searchParams.set('code', code);

        const shortRes = await fetch(tokenUrl);
        const shortJson = (await shortRes.json()) as { access_token?: string; error?: { message: string } };
        if (!shortRes.ok || !shortJson.access_token) {
          throw new Error(shortJson.error?.message ?? 'Meta token exchange failed');
        }

        const longUrl = new URL(`${GRAPH_BASE}/oauth/access_token`);
        longUrl.searchParams.set('grant_type', 'fb_exchange_token');
        longUrl.searchParams.set('client_id', appId);
        longUrl.searchParams.set('client_secret', appSecret);
        longUrl.searchParams.set('fb_exchange_token', shortJson.access_token);

        const longRes = await fetch(longUrl);
        const longJson = (await longRes.json()) as {
          access_token?: string;
          expires_in?: number;
          error?: { message: string };
        };
        if (!longRes.ok || !longJson.access_token) {
          throw new Error(longJson.error?.message ?? 'Meta long-lived token exchange failed');
        }

        const expiresAt = admin.firestore.Timestamp.fromMillis(
          Date.now() + (longJson.expires_in ?? 60 * 24 * 3600) * 1000,
        );

        const pagesUrl = `${GRAPH_BASE}/me/accounts?fields=id,name,access_token,picture{url},instagram_business_account{id,username,profile_picture_url}&access_token=${encodeURIComponent(longJson.access_token)}`;
        const pagesRes = await fetch(pagesUrl);
        const pagesJson = (await pagesRes.json()) as {
          data?: Array<{
            id: string;
            name: string;
            access_token: string;
            picture?: { data?: { url?: string } };
            instagram_business_account?: {
              id: string;
              username?: string;
              profile_picture_url?: string;
            };
          }>;
          error?: { message: string };
        };
        if (!pagesRes.ok) {
          throw new Error(pagesJson.error?.message ?? 'Failed to fetch Meta Pages');
        }

        const batch = db.batch();
        for (const page of pagesJson.data ?? []) {
          const fbId = `${stateDoc.ownerUid}_facebook_${page.id}`;
          batch.set(db.collection('connected_accounts').doc(fbId), {
            id: fbId,
            ownerUid: stateDoc.ownerUid,
            platform: 'facebook',
            externalAccountId: page.id,
            displayName: page.name,
            avatarUrl: page.picture?.data?.url ?? '',
            encryptedAccessToken: encryptToken(page.access_token),
            tokenExpiresAt: expiresAt,
            status: 'active',
            meta: { pageId: page.id },
            updatedAt: now,
          });

          if (page.instagram_business_account) {
            const ig = page.instagram_business_account;
            const igId = `${stateDoc.ownerUid}_instagram_${ig.id}`;
            batch.set(db.collection('connected_accounts').doc(igId), {
              id: igId,
              ownerUid: stateDoc.ownerUid,
              platform: 'instagram',
              externalAccountId: ig.id,
              displayName: ig.username ? `@${ig.username}` : page.name,
              avatarUrl: ig.profile_picture_url ?? '',
              encryptedAccessToken: encryptToken(longJson.access_token),
              tokenExpiresAt: expiresAt,
              status: 'active',
              meta: { pageId: page.id },
              updatedAt: now,
            });
          }
        }
        await batch.commit();
      } else if (stateDoc.platform === 'threads') {
        const appId = THREADS_APP_ID.value().trim();
        const appSecret = THREADS_APP_SECRET.value().trim();

        const shortRes = await fetch(`${THREADS_BASE}/oauth/access_token`, {
          method: 'POST',
          headers: { 'content-type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_id: appId,
            client_secret: appSecret,
            grant_type: 'authorization_code',
            redirect_uri: stateDoc.callbackUrl,
            code,
          }),
        });
        const shortJson = (await shortRes.json()) as { access_token?: string; error_message?: string };
        if (!shortRes.ok || !shortJson.access_token) {
          throw new Error(shortJson.error_message ?? 'Threads token exchange failed');
        }

        const longUrl = new URL(`${THREADS_BASE}/access_token`);
        longUrl.searchParams.set('grant_type', 'th_exchange_token');
        longUrl.searchParams.set('client_secret', appSecret);
        longUrl.searchParams.set('access_token', shortJson.access_token);

        const longRes = await fetch(longUrl);
        const longJson = (await longRes.json()) as { access_token?: string; expires_in?: number };
        if (!longRes.ok || !longJson.access_token) {
          throw new Error('Threads long-lived token exchange failed');
        }

        const meRes = await fetch(
          `${THREADS_BASE}/v1.0/me?fields=id,username,threads_profile_picture_url&access_token=${encodeURIComponent(longJson.access_token)}`,
        );
        const meJson = (await meRes.json()) as {
          id?: string;
          username?: string;
          threads_profile_picture_url?: string;
        };
        if (!meRes.ok || !meJson.id) {
          throw new Error('Failed to fetch Threads profile');
        }

        const docId = `${stateDoc.ownerUid}_threads_${meJson.id}`;
        await db.collection('connected_accounts').doc(docId).set({
          id: docId,
          ownerUid: stateDoc.ownerUid,
          platform: 'threads',
          externalAccountId: meJson.id,
          displayName: meJson.username ? `@${meJson.username}` : meJson.id,
          avatarUrl: meJson.threads_profile_picture_url ?? '',
          encryptedAccessToken: encryptToken(longJson.access_token),
          tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
            Date.now() + (longJson.expires_in ?? 60 * 24 * 3600) * 1000,
          ),
          status: 'active',
          updatedAt: now,
        });
      } else {
        const clientKey = TIKTOK_CLIENT_KEY.value().trim();
        const clientSecret = TIKTOK_CLIENT_SECRET.value().trim();

        const tokenRes = await fetch(`${TIKTOK_API}/oauth/token/`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
          body: new URLSearchParams({
            client_key: clientKey,
            client_secret: clientSecret,
            code,
            grant_type: 'authorization_code',
            redirect_uri: stateDoc.callbackUrl,
            code_verifier: stateDoc.codeVerifier ?? '',
          }),
        });

        const tokenJson = (await tokenRes.json()) as {
          access_token?: string;
          refresh_token?: string;
          expires_in?: number;
          open_id?: string;
          error_description?: string;
        };
        if (!tokenRes.ok || !tokenJson.access_token || !tokenJson.refresh_token) {
          throw new Error(tokenJson.error_description ?? 'TikTok token exchange failed');
        }

        const userRes = await fetch(
          `${TIKTOK_API}/user/info/?fields=open_id,display_name,avatar_url`,
          { headers: { Authorization: `Bearer ${tokenJson.access_token}` } },
        );
        const userJson = (await userRes.json()) as {
          data?: { user?: { open_id?: string; display_name?: string; avatar_url?: string } };
        };
        const user = userJson.data?.user;
        const openId = user?.open_id ?? tokenJson.open_id ?? '';
        if (!openId) {
          throw new Error('Failed to fetch TikTok open_id');
        }

        const docId = `${stateDoc.ownerUid}_tiktok_${openId}`;
        await db.collection('connected_accounts').doc(docId).set({
          id: docId,
          ownerUid: stateDoc.ownerUid,
          platform: 'tiktok',
          externalAccountId: openId,
          displayName: user?.display_name ?? openId,
          avatarUrl: user?.avatar_url ?? '',
          encryptedAccessToken: encryptToken(tokenJson.access_token),
          encryptedRefreshToken: encryptToken(tokenJson.refresh_token),
          tokenExpiresAt: admin.firestore.Timestamp.fromMillis(
            Date.now() + (tokenJson.expires_in ?? 86400) * 1000,
          ),
          status: 'active',
          updatedAt: now,
        });
      }

      const redirect = new URL(stateDoc.webRedirectUrl);
      redirect.searchParams.set('connected', stateDoc.platform);
      res.redirect(302, redirect.toString());
    } catch (err) {
      const message = err instanceof Error ? err.message : 'OAuth error';
      res.status(500).send(`OAuth failed: ${message}`);
    }
  },
);
