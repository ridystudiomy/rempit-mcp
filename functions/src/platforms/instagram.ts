import type { PostMedia } from '../types/models';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

export type ContainerState = 'IN_PROGRESS' | 'FINISHED' | 'ERROR';

export async function createInstagramContainer(params: {
  igUserId: string;
  accessToken: string;
  caption: string;
  media?: PostMedia;
}): Promise<{ containerId: string }> {
  const { igUserId, accessToken, caption, media } = params;
  if (!media) {
    throw new Error('Instagram requires an image (JPEG) or video (MP4)');
  }
  if (media.mimeType === 'image/png') {
    throw new Error('Instagram Graph API does not support PNG; use image/jpeg or video/mp4');
  }

  const body = new URLSearchParams({
    access_token: accessToken,
    caption,
  });

  if (media.mimeType === 'video/mp4') {
    body.set('media_type', 'REELS');
    body.set('video_url', media.publicUrl);
  } else {
    body.set('image_url', media.publicUrl);
  }

  const res = await fetch(`${GRAPH_BASE}/${encodeURIComponent(igUserId)}/media`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });

  const json = (await res.json()) as { id?: string; error?: { message: string } };
  if (!res.ok || !json.id) {
    throw new Error(`Instagram container creation failed: ${json.error?.message ?? res.statusText}`);
  }

  return { containerId: json.id };
}

export async function checkInstagramContainerStatus(params: {
  containerId: string;
  accessToken: string;
}): Promise<{ state: ContainerState; errorMessage?: string }> {
  const url = `${GRAPH_BASE}/${encodeURIComponent(params.containerId)}?fields=status_code,status&access_token=${encodeURIComponent(params.accessToken)}`;
  const res = await fetch(url);
  const json = (await res.json()) as {
    status_code?: string;
    status?: string;
    error?: { message: string };
  };

  if (!res.ok) {
    throw new Error(`Instagram status check failed: ${json.error?.message ?? res.statusText}`);
  }

  const code = json.status_code ?? 'IN_PROGRESS';
  if (code === 'FINISHED' || code === 'PUBLISHED') {
    return { state: 'FINISHED' };
  }
  if (code === 'ERROR' || code === 'EXPIRED') {
    return { state: 'ERROR', errorMessage: json.status ?? `Container ${code}` };
  }
  return { state: 'IN_PROGRESS' };
}

export async function publishInstagramContainer(params: {
  igUserId: string;
  containerId: string;
  accessToken: string;
}): Promise<{ platformPostId: string }> {
  const body = new URLSearchParams({
    creation_id: params.containerId,
    access_token: params.accessToken,
  });

  const res = await fetch(
    `${GRAPH_BASE}/${encodeURIComponent(params.igUserId)}/media_publish`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    },
  );

  const json = (await res.json()) as { id?: string; error?: { message: string } };
  if (!res.ok || !json.id) {
    throw new Error(`Instagram publish failed: ${json.error?.message ?? res.statusText}`);
  }

  return { platformPostId: json.id };
}
