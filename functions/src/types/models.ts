import type { Timestamp } from 'firebase-admin/firestore';

export type Platform = 'facebook' | 'instagram' | 'threads' | 'tiktok';

export interface ConnectedAccount {
  id: string;
  ownerUid: string;
  platform: Platform;
  externalAccountId: string;
  displayName: string;
  avatarUrl?: string;
  encryptedAccessToken: string;
  encryptedRefreshToken?: string;
  tokenExpiresAt: Timestamp;
  status: 'active' | 'needs_reconnect';
  meta?: Record<string, string>;
  updatedAt: Timestamp;
}

export interface PostMedia {
  r2Key: string;
  publicUrl: string;
  mimeType: 'image/jpeg' | 'image/png' | 'video/mp4';
  sizeBytes: number;
}

export interface ScheduledPost {
  id: string;
  ownerUid: string;
  caption: string;
  platformOverrides?: Partial<Record<Platform, string>>;
  media?: PostMedia; // Single media + text for v1
  scheduledAt: Timestamp;
  timezone: string;
  status: 'draft' | 'queued' | 'processing' | 'published' | 'partial' | 'failed';
  createdAt: Timestamp;
  updatedAt: Timestamp;
}

export interface PostTarget {
  id: string;
  accountId: string;
  platform: Platform;
  status: 'queued' | 'creating_container' | 'polling' | 'published' | 'failed';
  tiktokMode?: 'inbox_draft' | 'direct_post';
  containerId?: string;
  platformPostId?: string;
  attempts: number;
  lastError?: string;
  nextRetryAt?: Timestamp;
  publishedAt?: Timestamp;
}
