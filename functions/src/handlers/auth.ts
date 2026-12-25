import { timingSafeEqual } from 'node:crypto';
import * as admin from 'firebase-admin';
import type { Request } from 'firebase-functions/v2/https';
import { MCP_API_KEY, OWNER_EMAIL_ALLOWLIST, OWNER_UID } from '../config/secrets';

export interface AuthContext {
  uid: string;
  via: 'firebase' | 'mcp_api_key';
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export async function authenticateRequest(req: Request): Promise<AuthContext> {
  const mcpHeader = req.header('x-mcp-api-key');
  if (mcpHeader) {
    const expectedKey = MCP_API_KEY.value().trim();
    const ownerUid = OWNER_UID.value().trim();
    if (!expectedKey || !ownerUid || !safeEqual(mcpHeader.trim(), expectedKey)) {
      throw new Error('Unauthorized: invalid MCP API key');
    }
    return { uid: ownerUid, via: 'mcp_api_key' };
  }

  const authHeader = req.header('authorization') ?? '';
  if (!authHeader.startsWith('Bearer ')) {
    throw new Error('Unauthorized: missing Bearer token');
  }

  const idToken = authHeader.slice('Bearer '.length).trim();
  const decoded = await admin.auth().verifyIdToken(idToken);
  const allowlist = OWNER_EMAIL_ALLOWLIST.value()
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  if (allowlist.length > 0) {
    const email = (decoded.email ?? '').toLowerCase();
    if (!email || !allowlist.includes(email)) {
      throw new Error('Forbidden: email not in OWNER_EMAIL_ALLOWLIST');
    }
  }

  return { uid: decoded.uid, via: 'firebase' };
}
