export const ALLOWED_ORIGINS: (string | RegExp)[] = [
  'http://localhost:5173',
  'https://rempit-mcp.ridystudiomy.workers.dev',
  /^https:\/\/[a-z0-9-]+\.pages\.dev$/,
];

export const MAX_IMAGE_BYTES = 8 * 1024 * 1024; // 8 MB
export const MAX_VIDEO_BYTES = 250 * 1024 * 1024; // 250 MB

export const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png']);
export const ALLOWED_VIDEO_MIMES = new Set(['video/mp4']);
