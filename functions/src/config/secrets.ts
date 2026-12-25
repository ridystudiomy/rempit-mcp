import { defineSecret } from 'firebase-functions/params';

export const TOKEN_ENCRYPTION_KEY = defineSecret('TOKEN_ENCRYPTION_KEY');
export const R2_ACCOUNT_ID = defineSecret('R2_ACCOUNT_ID');
export const R2_ACCESS_KEY_ID = defineSecret('R2_ACCESS_KEY_ID');
export const R2_SECRET_ACCESS_KEY = defineSecret('R2_SECRET_ACCESS_KEY');
export const R2_BUCKET_NAME = defineSecret('R2_BUCKET_NAME');
export const R2_PUBLIC_BASE_URL = defineSecret('R2_PUBLIC_BASE_URL');

export const META_APP_ID = defineSecret('META_APP_ID');
export const META_APP_SECRET = defineSecret('META_APP_SECRET');
export const THREADS_APP_ID = defineSecret('THREADS_APP_ID');
export const THREADS_APP_SECRET = defineSecret('THREADS_APP_SECRET');
export const TIKTOK_CLIENT_KEY = defineSecret('TIKTOK_CLIENT_KEY');
export const TIKTOK_CLIENT_SECRET = defineSecret('TIKTOK_CLIENT_SECRET');

export const OWNER_EMAIL_ALLOWLIST = defineSecret('OWNER_EMAIL_ALLOWLIST');
export const MCP_API_KEY = defineSecret('MCP_API_KEY');
export const OWNER_UID = defineSecret('OWNER_UID');
