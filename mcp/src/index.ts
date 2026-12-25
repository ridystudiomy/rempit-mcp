#!/usr/bin/env node
import { readFile, stat } from 'node:fs/promises';
import { basename, extname } from 'node:path';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

const API_BASE_URL = (process.env.REMPIT_API_BASE_URL ?? '').replace(/\/+$/, '');
const MCP_API_KEY = process.env.REMPIT_MCP_API_KEY ?? '';

function requireConfig(): { baseUrl: string; apiKey: string } {
  if (!API_BASE_URL || !MCP_API_KEY) {
    throw new Error(
      'Missing REMPIT_API_BASE_URL or REMPIT_MCP_API_KEY environment variables.',
    );
  }
  return { baseUrl: API_BASE_URL, apiKey: MCP_API_KEY };
}

async function callApi<T>(path: string, init: RequestInit = {}): Promise<T> {
  const { baseUrl, apiKey } = requireConfig();
  const res = await fetch(`${baseUrl}${path}`, {
    ...init,
    headers: {
      'content-type': 'application/json',
      'x-mcp-api-key': apiKey,
      ...(init.headers ?? {}),
    },
  });
  const text = await res.text();
  if (!res.ok) {
    throw new Error(`API ${res.status}: ${text}`);
  }
  return JSON.parse(text) as T;
}

const EXT_TO_MIME: Record<string, 'image/jpeg' | 'image/png' | 'video/mp4'> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.mp4': 'video/mp4',
};

const server = new McpServer({
  name: 'rempit-mcp',
  version: '0.1.0',
});

server.tool(
  'list_accounts',
  'List connected Facebook, Instagram, Threads, and TikTok accounts.',
  {},
  async () => {
    const data = await callApi('/accounts', { method: 'GET' });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  'upload_media',
  'Upload a local image (jpg/png <= 8MB) or video (mp4 <= 250MB) directly to Cloudflare R2 and return its publicUrl and r2Key.',
  {
    filePath: z.string().describe('Absolute local path to the image or MP4 file'),
  },
  async ({ filePath }) => {
    const ext = extname(filePath).toLowerCase();
    const mimeType = EXT_TO_MIME[ext];
    if (!mimeType) {
      throw new Error(`Unsupported file extension "${ext}". Allowed: .jpg, .jpeg, .png, .mp4`);
    }
    const info = await stat(filePath);
    const presign = await callApi<{
      uploadUrl: string;
      r2Key: string;
      publicUrl: string;
    }>('/getUploadUrl', {
      method: 'POST',
      body: JSON.stringify({
        filename: basename(filePath),
        mimeType,
        sizeBytes: info.size,
      }),
    });

    const bytes = await readFile(filePath);
    const putRes = await fetch(presign.uploadUrl, {
      method: 'PUT',
      headers: {
        'content-type': mimeType,
        'content-length': String(info.size),
      },
      body: bytes,
    });
    if (!putRes.ok) {
      throw new Error(`R2 upload failed (${putRes.status}): ${await putRes.text()}`);
    }

    return {
      content: [
        {
          type: 'text',
          text: JSON.stringify(
            {
              r2Key: presign.r2Key,
              publicUrl: presign.publicUrl,
              mimeType,
              sizeBytes: info.size,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.tool(
  'schedule_post',
  'Schedule a single-media or text post to one or more connected social accounts.',
  {
    caption: z.string().min(1),
    accountIds: z.array(z.string()).min(1),
    scheduledAtIso: z.string().describe('ISO-8601 timestamp, e.g. 2026-12-25T09:00:00+08:00'),
    timezone: z.string().default('Asia/Kuala_Lumpur'),
    tiktokMode: z.enum(['inbox_draft', 'direct_post']).default('inbox_draft'),
    platformOverrides: z
      .object({
        facebook: z.string().optional(),
        instagram: z.string().optional(),
        threads: z.string().max(500).optional(),
        tiktok: z.string().optional(),
      })
      .optional(),
    media: z
      .object({
        r2Key: z.string(),
        publicUrl: z.string().url(),
        mimeType: z.enum(['image/jpeg', 'image/png', 'video/mp4']),
        sizeBytes: z.number().positive(),
      })
      .optional(),
  },
  async (args) => {
    const data = await callApi('/posts', {
      method: 'POST',
      body: JSON.stringify(args),
    });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  'list_posts',
  'List scheduled, processing, published, or failed posts.',
  {
    status: z.enum(['draft', 'queued', 'processing', 'published', 'partial', 'failed']).optional(),
  },
  async ({ status }) => {
    const query = status ? `?status=${encodeURIComponent(status)}` : '';
    const data = await callApi(`/posts${query}`, { method: 'GET' });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  'get_post',
  'Get details and per-platform target statuses for a specific post.',
  { postId: z.string() },
  async ({ postId }) => {
    const data = await callApi(`/posts/${encodeURIComponent(postId)}`, { method: 'GET' });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  'retry_post',
  'Retry failed targets on a post.',
  { postId: z.string() },
  async ({ postId }) => {
    const data = await callApi(`/posts/${encodeURIComponent(postId)}/retry`, { method: 'POST' });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

server.tool(
  'delete_post',
  'Delete/cancel a scheduled post.',
  { postId: z.string() },
  async ({ postId }) => {
    const data = await callApi(`/posts/${encodeURIComponent(postId)}`, { method: 'DELETE' });
    return { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error('rempit-mcp fatal error:', err);
  process.exit(1);
});
