import type { PostMedia } from '../types/models';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

export interface FacebookPublishParams {
  pageId: string;
  pageAccessToken: string;
  caption: string;
  media?: PostMedia;
}

export async function publishFacebookPagePost(
  params: FacebookPublishParams,
): Promise<{ platformPostId: string }> {
  const { pageId, pageAccessToken, caption, media } = params;

  let endpoint = `${GRAPH_BASE}/${encodeURIComponent(pageId)}/feed`;
  const body = new URLSearchParams({ access_token: pageAccessToken });

  if (!media) {
    body.set('message', caption);
  } else if (media.mimeType === 'video/mp4') {
    endpoint = `${GRAPH_BASE}/${encodeURIComponent(pageId)}/videos`;
    body.set('file_url', media.publicUrl);
    body.set('description', caption);
  } else {
    endpoint = `${GRAPH_BASE}/${encodeURIComponent(pageId)}/photos`;
    body.set('url', media.publicUrl);
    body.set('caption', caption);
  }

  const res = await fetch(endpoint, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body,
  });

  const json = (await res.json()) as { id?: string; post_id?: string; error?: { message: string } };
  if (!res.ok || (!json.id && !json.post_id)) {
    throw new Error(`Facebook publish failed: ${json.error?.message ?? res.statusText}`);
  }

  return { platformPostId: json.post_id ?? json.id! };
}
