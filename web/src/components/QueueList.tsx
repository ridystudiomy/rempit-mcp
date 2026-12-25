import { useState } from 'react';
import { Film, FileText, Image as ImageIcon, Play, RefreshCw, Trash2, X } from 'lucide-react';
import {
  deletePost,
  retryPost,
  type Platform,
  type PostMedia,
  type ScheduledPost,
} from '../lib/api';
import {
  getPostTypeCategory,
  getPostTypeLabel,
  getTargetPostTypeLabel,
  PLATFORM_PILL_STYLE,
  type PostTypeCategory,
} from '../lib/postMeta';

interface Props {
  posts: ScheduledPost[];
  onRefresh: () => void;
}

const BADGE_STYLES: Record<ScheduledPost['status'], string> = {
  draft: 'bg-slate-800 text-slate-300',
  queued: 'bg-[#2d6bff]/15 text-[#7aa2ff] border border-[#2d6bff]/40',
  processing: 'bg-[#ffb000]/15 text-[#ffb000] border border-[#ffb000]/40',
  published: 'bg-emerald-950/80 text-emerald-300 border border-emerald-800',
  partial: 'bg-[#ff7a00]/15 text-[#ff7a00] border border-[#ff7a00]/40',
  failed: 'bg-rose-950/80 text-rose-300 border border-rose-800',
};

type FilterStatus = 'all' | ScheduledPost['status'];
type FilterPlatform = 'all' | Platform;
type FilterType = 'all' | PostTypeCategory;

export function QueueList({ posts, onRefresh }: Props) {
  const [statusFilter, setStatusFilter] = useState<FilterStatus>('all');
  const [platformFilter, setPlatformFilter] = useState<FilterPlatform>('all');
  const [typeFilter, setTypeFilter] = useState<FilterType>('all');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [previewMedia, setPreviewMedia] = useState<PostMedia | null>(null);

  const filtered = posts.filter((post) => {
    if (statusFilter !== 'all' && post.status !== statusFilter) return false;
    if (typeFilter !== 'all' && getPostTypeCategory(post) !== typeFilter) return false;
    if (platformFilter !== 'all') {
      const list = post.targets ?? [];
      if (!list.some((t) => t.platform === platformFilter)) return false;
    }
    return true;
  });

  async function handleRetry(postId: string) {
    setBusyId(postId);
    try {
      await retryPost(postId);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  async function handleDelete(postId: string) {
    setBusyId(postId);
    try {
      await deletePost(postId);
      onRefresh();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="space-y-4">
      <div className="surface-card p-3.5 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'queued', 'processing', 'published', 'partial', 'failed'] as const).map(
              (st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setStatusFilter(st)}
                  className={`px-3 py-1 rounded-lg text-xs font-semibold capitalize transition cursor-pointer ${
                    statusFilter === st
                      ? 'bg-[#ff7a00]/20 text-[var(--color-amber)] border border-[#ff7a00]/60'
                      : 'bg-[var(--color-bg)] text-[var(--color-muted)] border border-[var(--color-line)] hover:text-white'
                  }`}
                >
                  {st}
                </button>
              ),
            )}
          </div>

          <button
            type="button"
            onClick={onRefresh}
            className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-medium bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-muted)] hover:text-white hover:border-[var(--color-line-strong)] transition cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-[var(--color-line)]">
          <select
            value={platformFilter}
            onChange={(e) => setPlatformFilter(e.target.value as FilterPlatform)}
            className="surface-input px-2.5 py-1 text-xs font-medium"
            aria-label="Filter by platform"
          >
            <option value="all">All Platforms</option>
            <option value="facebook">Facebook</option>
            <option value="instagram">Instagram</option>
            <option value="threads">Threads</option>
            <option value="tiktok">TikTok</option>
          </select>

          <select
            value={typeFilter}
            onChange={(e) => setTypeFilter(e.target.value as FilterType)}
            className="surface-input px-2.5 py-1 text-xs font-medium"
            aria-label="Filter by post type"
          >
            <option value="all">All Post Types</option>
            <option value="video">Reel / Video</option>
            <option value="image">Image Post</option>
            <option value="text">Text Only</option>
          </select>

          <span className="text-xs text-[var(--color-muted)] ml-auto">
            Showing {filtered.length} of {posts.length}
          </span>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="surface-card p-10 text-center text-sm text-[var(--color-muted)]">
          No matching posts found.
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((post) => {
            const postTargets = post.targets ?? [];
            const typeCat = getPostTypeCategory(post);
            const TypeIcon = typeCat === 'video' ? Film : typeCat === 'image' ? ImageIcon : FileText;

            return (
              <div key={post.id} className="surface-card p-4 space-y-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    {post.media && (
                      <button
                        type="button"
                        onClick={() => setPreviewMedia(post.media!)}
                        className="relative w-28 h-20 rounded-lg overflow-hidden border border-[var(--color-line)] hover:border-[var(--color-accent)] bg-black shrink-0 group cursor-pointer transition"
                        title="Click to preview media"
                      >
                        {post.media.mimeType === 'video/mp4' ? (
                          <>
                            <video
                              src={`${post.media.publicUrl}#t=0.5`}
                              preload="metadata"
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                            <span className="absolute inset-0 flex items-center justify-center bg-black/35 group-hover:bg-black/20 transition">
                              <span className="w-8 h-8 rounded-full bg-[#ff7a00] text-[#170e06] flex items-center justify-center shadow-lg">
                                <Play className="w-4 h-4 fill-current ml-0.5" />
                              </span>
                            </span>
                          </>
                        ) : (
                          <img
                            src={post.media.publicUrl}
                            alt="Post media"
                            className="w-full h-full object-cover"
                          />
                        )}
                      </button>
                    )}

                    <div className="space-y-2 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${BADGE_STYLES[post.status]}`}
                        >
                          {post.status}
                        </span>
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-xs font-medium bg-[var(--color-bg)] border border-[var(--color-line)] text-[var(--color-muted)]">
                          <TypeIcon className="w-3 h-3 text-[var(--color-accent)]" />
                          {getPostTypeLabel(post)}
                        </span>
                        <span className="text-xs text-[var(--color-muted)]">
                          {new Date(post.scheduledAt).toLocaleString()} ({post.timezone})
                        </span>
                      </div>

                      <p className="text-sm text-white line-clamp-2">{post.caption}</p>

                      {postTargets.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {postTargets.map((t) => (
                            <span
                              key={t.id}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-semibold capitalize ${PLATFORM_PILL_STYLE[t.platform]}`}
                            >
                              {t.platform} &middot; {getTargetPostTypeLabel(t, post)}
                            </span>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {(post.status === 'failed' || post.status === 'partial') && (
                      <button
                        type="button"
                        disabled={busyId === post.id}
                        onClick={() => void handleRetry(post.id)}
                        className="p-2 rounded-lg bg-[var(--color-card-2)] hover:bg-[#ff7a00]/20 text-[var(--color-amber)] transition"
                        title="Retry failed targets"
                      >
                        <RefreshCw className="w-4 h-4" />
                      </button>
                    )}
                    <button
                      type="button"
                      disabled={busyId === post.id}
                      onClick={() => void handleDelete(post.id)}
                      className="p-2 rounded-lg bg-[var(--color-card-2)] hover:bg-rose-950 text-[var(--color-muted)] hover:text-rose-300 transition"
                      title="Delete post"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {postTargets.length > 0 && (
                  <div className="space-y-1.5 border-t border-[var(--color-line)] pt-2.5">
                    {postTargets.map((t) => (
                      <div
                        key={t.id}
                        className="flex items-center justify-between text-xs bg-[var(--color-bg)] border border-[var(--color-line)] rounded-lg px-3 py-2"
                      >
                        <span className="capitalize font-semibold text-white">
                          {t.platform} ({getTargetPostTypeLabel(t, post)})
                        </span>
                        <div className="text-right">
                          <span className="text-[var(--color-muted)] capitalize">{t.status}</span>
                          {t.lastError && (
                            <p className="text-rose-400 mt-0.5">{t.lastError}</p>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {previewMedia && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setPreviewMedia(null)}
        >
          <div
            className="surface-card max-w-2xl w-full p-4 space-y-3 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-[var(--color-amber)]">
                {previewMedia.mimeType} &middot;{' '}
                {(previewMedia.sizeBytes / (1024 * 1024)).toFixed(2)} MB
              </span>
              <button
                type="button"
                onClick={() => setPreviewMedia(null)}
                className="p-1.5 rounded-lg bg-[var(--color-card-2)] text-[var(--color-muted)] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {previewMedia.mimeType === 'video/mp4' ? (
              <video
                src={previewMedia.publicUrl}
                controls
                autoPlay
                className="w-full max-h-[75vh] rounded-xl bg-black"
              />
            ) : (
              <img
                src={previewMedia.publicUrl}
                alt="Media preview"
                className="w-full max-h-[75vh] rounded-xl object-contain bg-black"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
