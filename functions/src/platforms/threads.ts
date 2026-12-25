import type { PostMedia } from '../types/models';
import type { ContainerState } from './instagram';

const THREADS_BASE = 'https://graph.threads.net/v1.0';

export async function createThreadsContainer(params: {
  threadsUserId: string;
  accessToken: string;
  caption: string;
  media?: PostMedia;
}): Promise<{ containerId: string }> {
  const { threadsUserId, accessToken, caption, media } = params;
  if (caption.length > 500) {
    throw new Error('Threads caption exceeds 500 characters');
  }

  const body = new URLSearchParams({
    access_token: accessToken,
    text: caption,
  });

  if (!media) {
    body.set('media_type', 'TEXT');
  } else if (media.mimeType === 'video/mp4') {
    body.set('media_type', 'VIDEO');
    body.set('video_url', media.publicUrl);
  } else {
    body.set('media_type', 'IMAGE');
    body.set('image_url', media.publicUrl);
  }

  const res = await fetch(`${THREADS_BASE}/${encodeURIComponent(threadsUserId)}/threads`, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });

  const json = (await res.json()) as { id?: string; error?: { message: string } };
  if (!res.ok || !json.id) {
    throw new Error(`Threads container creation failed: ${json.error?.message ?? res.statusText}`);
  }

  return { containerId: json.id };
}

export async function checkThreadsContainerStatus(params: {
  containerId: string;
  accessToken: string;
}): Promise<{ state: ContainerState; errorMessage?: string }> {
  const url = `${THREADS_BASE}/${encodeURIComponent(params.containerId)}?fields=status,error_message&access_token=${encodeURIComponent(params.accessToken)}`;
  const res = await fetch(url);
  const json = (await res.json()) as {
    status?: string;
    error_message?: string;
    error?: { message: string };
  };

  if (!res.ok) {
    throw new Error(`Threads status check failed: ${json.error?.message ?? res.statusText}`);
  }

  const status = json.status ?? 'IN_PROGRESS';
  if (status === 'FINISHED' || status === 'PUBLISHED') {
    return { state: 'FINISHED' };
  }
  if (status === 'ERROR' || status === 'EXPIRED') {
    return { state: 'ERROR', errorMessage: json.error_message ?? `Container ${status}` };
  }
  return { state: 'IN_PROGRESS' };
}

export async function publishThreadsContainer(params: {
  threadsUserId: string;
  containerId: string;
  accessToken: string;
}): Promise<{ platformPostId: string }> {
  const body = new URLSearchParams({
    creation_id: params.containerId,
    access_token: params.accessToken,
  });

  const res = await fetch(
    `${THREADS_BASE}/${encodeURIComponent(params.threadsUserId)}/threads_publish`,
    {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    },
  );

  const json = (await res.json()) as { id?: string; error?: { message: string } };
  if (!res.ok || !json.id) {
    throw new Error(`Threads publish failed: ${json.error?.message ?? res.statusText}`);
  }

  return { platformPostId: json.id };
}
