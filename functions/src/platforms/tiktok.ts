import type { PostMedia } from '../types/models';
import type { ContainerState } from './instagram';

const TIKTOK_API = 'https://open.tiktokapis.com/v2';

export interface TikTokCreatorInfo {
  privacy_level_options?: string[];
  max_video_post_duration_sec?: number;
}

export async function queryTikTokCreatorInfo(
  accessToken: string,
): Promise<TikTokCreatorInfo> {
  const res = await fetch(`${TIKTOK_API}/post/publish/creator_info/query/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({}),
  });

  const json = (await res.json()) as {
    data?: TikTokCreatorInfo;
    error?: { code?: string; message?: string };
  };

  if (!res.ok || (json.error?.code && json.error.code !== 'ok')) {
    throw new Error(
      `TikTok creator_info failed: ${json.error?.message ?? res.statusText}`,
    );
  }

  return json.data ?? {};
}

export async function initTikTokPublish(params: {
  accessToken: string;
  mode: 'inbox_draft' | 'direct_post';
  caption: string;
  media?: PostMedia;
}): Promise<{ publishId: string }> {
  const { accessToken, mode, caption, media } = params;
  if (!media || media.mimeType !== 'video/mp4') {
    throw new Error('TikTok publishing requires a video/mp4 media attachment');
  }

  if (mode === 'inbox_draft') {
    const res = await fetch(`${TIKTOK_API}/post/publish/inbox/video/init/`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
      },
      body: JSON.stringify({
        source_info: {
          source: 'PULL_FROM_URL',
          video_url: media.publicUrl,
        },
      }),
    });

    const json = (await res.json()) as {
      data?: { publish_id?: string };
      error?: { code?: string; message?: string };
    };
    if (!res.ok || !json.data?.publish_id) {
      throw new Error(
        `TikTok inbox_draft init failed: ${json.error?.message ?? res.statusText}`,
      );
    }
    return { publishId: json.data.publish_id };
  }

  const creatorInfo = await queryTikTokCreatorInfo(accessToken);
  const privacyOptions = creatorInfo.privacy_level_options ?? ['SELF_ONLY'];
  const privacyLevel = privacyOptions.includes('PUBLIC_TO_EVERYONE')
    ? 'PUBLIC_TO_EVERYONE'
    : (privacyOptions[0] ?? 'SELF_ONLY');

  const res = await fetch(`${TIKTOK_API}/post/publish/video/init/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({
      post_info: {
        title: caption.slice(0, 2200),
        privacy_level: privacyLevel,
      },
      source_info: {
        source: 'PULL_FROM_URL',
        video_url: media.publicUrl,
      },
    }),
  });

  const json = (await res.json()) as {
    data?: { publish_id?: string };
    error?: { code?: string; message?: string };
  };
  if (!res.ok || !json.data?.publish_id) {
    throw new Error(
      `TikTok direct_post init failed: ${json.error?.message ?? res.statusText}`,
    );
  }
  return { publishId: json.data.publish_id };
}

export async function checkTikTokPublishStatus(params: {
  accessToken: string;
  publishId: string;
}): Promise<{ state: ContainerState; platformPostId?: string; errorMessage?: string }> {
  const res = await fetch(`${TIKTOK_API}/post/publish/status/fetch/`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${params.accessToken}`,
      'Content-Type': 'application/json; charset=UTF-8',
    },
    body: JSON.stringify({ publish_id: params.publishId }),
  });

  const json = (await res.json()) as {
    data?: {
      status?: string;
      fail_reason?: string;
      publicaly_available_post_id?: string[];
    };
    error?: { code?: string; message?: string };
  };

  if (!res.ok) {
    throw new Error(
      `TikTok status fetch failed: ${json.error?.message ?? res.statusText}`,
    );
  }

  const status = json.data?.status ?? 'PROCESSING_UPLOAD';
  if (status === 'PUBLISH_COMPLETE' || status === 'SEND_TO_USER_INBOX') {
    return {
      state: 'FINISHED',
      platformPostId: json.data?.publicaly_available_post_id?.[0] ?? params.publishId,
    };
  }
  if (status === 'FAILED') {
    return {
      state: 'ERROR',
      errorMessage: json.data?.fail_reason ?? 'TikTok publish failed',
    };
  }
  return { state: 'IN_PROGRESS' };
}

export async function refreshTikTokToken(params: {
  clientKey: string;
  clientSecret: string;
  refreshToken: string;
}): Promise<{
  accessToken: string;
  refreshToken: string;
  expiresInSeconds: number;
}> {
  const res = await fetch(`${TIKTOK_API}/oauth/token/`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_key: params.clientKey,
      client_secret: params.clientSecret,
      grant_type: 'refresh_token',
      refresh_token: params.refreshToken,
    }),
  });

  const json = (await res.json()) as {
    access_token?: string;
    refresh_token?: string;
    expires_in?: number;
    error_description?: string;
  };

  if (!res.ok || !json.access_token) {
    throw new Error(
      `TikTok token refresh failed: ${json.error_description ?? res.statusText}`,
    );
  }

  return {
    accessToken: json.access_token,
    refreshToken: json.refresh_token ?? params.refreshToken,
    expiresInSeconds: json.expires_in ?? 86400,
  };
}
