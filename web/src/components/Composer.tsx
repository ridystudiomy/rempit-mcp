import { useState, type DragEvent } from 'react';
import { Check, Clock, Sparkles, Upload, X } from 'lucide-react';
import {
  createScheduledPost,
  uploadMediaToR2,
  type ConnectedAccount,
  type Platform,
  type PostMedia,
} from '../lib/api';

interface Props {
  accounts: ConnectedAccount[];
  onCreated: () => void;
}

const PLATFORM_DOT: Record<Platform, string> = {
  facebook: 'bg-[#2d6bff]',
  instagram: 'bg-gradient-to-tr from-[#ffb000] via-[#ff4d1c] to-[#d62976]',
  threads: 'bg-[#f5f7fa]',
  tiktok: 'bg-[#00f2ea]',
};

function toLocalInputValue(date: Date): string {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);
}

export function Composer({ accounts, onCreated }: Props) {
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [threadsOverride, setThreadsOverride] = useState('');
  const [tiktokMode, setTiktokMode] = useState<'inbox_draft' | 'direct_post'>('inbox_draft');
  const [scheduledLocal, setScheduledLocal] = useState(() =>
    toLocalInputValue(new Date(Date.now() + 30 * 60 * 1000)),
  );
  const [media, setMedia] = useState<PostMedia | undefined>();
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kuala_Lumpur';
  const selectedAccounts = accounts.filter((a) => selectedIds.includes(a.id));
  const hasThreads = selectedAccounts.some((a) => a.platform === 'threads');
  const hasTikTok = selectedAccounts.some((a) => a.platform === 'tiktok');
  const hasInstagram = selectedAccounts.some((a) => a.platform === 'instagram');

  const threadsText = threadsOverride || caption;
  const threadsTooLong = hasThreads && threadsText.length > 500;
  const igPngWarning = hasInstagram && media?.mimeType === 'image/png';

  function toggleAccount(id: string) {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  }

  function selectAllAccounts() {
    setSelectedIds(accounts.map((a) => a.id));
  }

  function setQuickTime(minutesFromNow: number) {
    setScheduledLocal(toLocalInputValue(new Date(Date.now() + minutesFromNow * 60 * 1000)));
  }

  function setTomorrowMorning() {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    setScheduledLocal(toLocalInputValue(d));
  }

  async function handleFile(file: File) {
    setError('');
    setUploading(true);
    try {
      const uploaded = await uploadMediaToR2(file);
      setMedia(uploaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  }

  function handleDrop(e: DragEvent<HTMLLabelElement>) {
    e.preventDefault();
    const file = e.dataTransfer.files[0];
    if (file) void handleFile(file);
  }

  async function handleSubmit() {
    setError('');
    setSuccess('');
    if (!caption.trim()) return setError('Caption is required.');
    if (selectedIds.length === 0) return setError('Select at least one account.');
    if (threadsTooLong) return setError('Threads caption must be 500 characters or fewer.');
    if (igPngWarning) return setError('Instagram requires JPEG or MP4 (PNG is not supported).');

    setSubmitting(true);
    try {
      const scheduledAtIso = new Date(scheduledLocal).toISOString();
      const platformOverrides: Partial<Record<Platform, string>> | undefined =
        threadsOverride.trim() ? { threads: threadsOverride.trim() } : undefined;

      await createScheduledPost({
        caption: caption.trim(),
        accountIds: selectedIds,
        scheduledAtIso,
        timezone,
        tiktokMode: hasTikTok ? tiktokMode : undefined,
        platformOverrides,
        media,
      });

      setCaption('');
      setThreadsOverride('');
      setMedia(undefined);
      setSuccess('Post scheduled! It will appear in your Queue.');
      onCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to schedule post');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="surface-card p-6 space-y-5 shadow-xl shadow-black/20">
        <div>
          <div className="flex items-center justify-between mb-2.5">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Target Accounts
            </label>
            {accounts.length > 0 && (
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={selectAllAccounts}
                  className="text-[var(--color-amber)] hover:underline font-medium"
                >
                  Select all
                </button>
                {selectedIds.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setSelectedIds([])}
                    className="text-[var(--color-muted)] hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
            )}
          </div>
          {accounts.length === 0 ? (
            <p className="text-sm text-[var(--color-muted)]">
              No accounts connected yet. Go to the Accounts tab first.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2.5">
              {accounts.map((acc) => {
                const active = selectedIds.includes(acc.id);
                return (
                  <button
                    key={acc.id}
                    type="button"
                    onClick={() => toggleAccount(acc.id)}
                    className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-sm border transition cursor-pointer ${
                      active
                        ? 'bg-[#ff7a00]/15 border-[#ff7a00] text-white shadow-sm shadow-[#ff7a00]/20'
                        : 'bg-[var(--color-bg)] border-[var(--color-line)] text-[var(--color-muted)] hover:border-[var(--color-line-strong)] hover:text-white'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full ${PLATFORM_DOT[acc.platform]}`} />
                    <span className="capitalize font-semibold">{acc.platform}:</span>
                    <span>{acc.displayName}</span>
                    {active && <Check className="w-3.5 h-3.5 text-[var(--color-amber)]" />}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center justify-between mb-2">
            <label className="text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Caption
            </label>
            <span className="text-xs text-[var(--color-muted)]">{caption.length} chars</span>
          </div>
          <textarea
            rows={4}
            value={caption}
            onChange={(e) => setCaption(e.target.value)}
            placeholder="Write your post caption..."
            className="w-full surface-input px-3.5 py-2.5 text-sm resize-y"
          />
          {hasThreads && (
            <div className="mt-3 p-3 rounded-xl bg-[var(--color-bg)] border border-[var(--color-line)] space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-[var(--color-muted)] font-medium">
                  Threads Override (optional, max 500 chars)
                </span>
                <span className={threadsTooLong ? 'text-rose-400 font-semibold' : 'text-[var(--color-amber)]'}>
                  {threadsText.length}/500
                </span>
              </div>
              <input
                type="text"
                value={threadsOverride}
                onChange={(e) => setThreadsOverride(e.target.value)}
                placeholder="Optional shorter caption for Threads..."
                className="w-full surface-input px-3 py-1.5 text-sm"
              />
            </div>
          )}
        </div>

        <div>
          <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)] mb-2">
            Media (Single JPEG, PNG, or MP4 — Direct to R2)
          </label>
          {media ? (
            <div className="bg-[var(--color-bg)] border border-[var(--color-line)] rounded-xl p-3 space-y-3">
              <div className="flex items-center justify-between text-sm">
                <div className="truncate flex items-center gap-2">
                  <span className="px-2 py-0.5 rounded-md bg-[#ff7a00]/15 text-[var(--color-amber)] text-xs font-semibold">
                    {media.mimeType}
                  </span>
                  <span className="text-[var(--color-muted)] text-xs">
                    {(media.sizeBytes / (1024 * 1024)).toFixed(2)} MB
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => setMedia(undefined)}
                  className="p-1 rounded-lg text-[var(--color-muted)] hover:text-rose-400 hover:bg-[var(--color-card-2)]"
                  title="Remove media"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              {media.mimeType === 'video/mp4' ? (
                <video
                  src={media.publicUrl}
                  controls
                  className="max-h-56 rounded-lg border border-[var(--color-line)] bg-black"
                />
              ) : (
                <img
                  src={media.publicUrl}
                  alt="Uploaded preview"
                  className="max-h-56 rounded-lg border border-[var(--color-line)] object-contain"
                />
              )}
            </div>
          ) : (
            <label
              onDragOver={(e) => e.preventDefault()}
              onDrop={handleDrop}
              className="flex flex-col items-center justify-center border border-dashed border-[var(--color-line-strong)] rounded-xl p-7 cursor-pointer hover:border-[var(--color-accent)] hover:bg-[var(--color-card-2)]/40 transition bg-[var(--color-bg)]"
            >
              <Upload className="w-6 h-6 text-[var(--color-accent)] mb-2" />
              <span className="text-sm font-medium text-white">
                {uploading ? 'Uploading directly to Cloudflare R2...' : 'Drag & drop or click to upload'}
              </span>
              <span className="text-xs text-[var(--color-muted)] mt-1">
                Images &le; 8 MB (JPEG for IG) &middot; MP4 Video &le; 250 MB
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,video/mp4"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFile(f);
                }}
              />
            </label>
          )}
          {igPngWarning && (
            <p className="text-xs text-[var(--color-amber)] mt-2">
              Instagram does not accept PNG images. Please upload a JPEG or MP4.
            </p>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div className="space-y-2">
            <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
              Schedule Time ({timezone})
            </label>
            <input
              type="datetime-local"
              value={scheduledLocal}
              onChange={(e) => setScheduledLocal(e.target.value)}
              className="w-full surface-input px-3 py-2 text-sm"
            />
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setQuickTime(15)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs text-[var(--color-muted)] hover:text-white transition"
              >
                <Clock className="w-3 h-3" /> +15m
              </button>
              <button
                type="button"
                onClick={() => setQuickTime(60)}
                className="px-2.5 py-1 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs text-[var(--color-muted)] hover:text-white transition"
              >
                +1h
              </button>
              <button
                type="button"
                onClick={setTomorrowMorning}
                className="px-2.5 py-1 rounded-lg bg-[var(--color-bg)] border border-[var(--color-line)] hover:border-[var(--color-accent)] text-xs text-[var(--color-muted)] hover:text-white transition"
              >
                Tomorrow 9:00 AM
              </button>
            </div>
          </div>

          {hasTikTok && (
            <div className="space-y-2">
              <label className="block text-xs font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                TikTok Mode
              </label>
              <select
                value={tiktokMode}
                onChange={(e) =>
                  setTiktokMode(e.target.value as 'inbox_draft' | 'direct_post')
                }
                className="w-full surface-input px-3 py-2 text-sm"
              >
                <option value="inbox_draft">Send to TikTok Drafts (No audit needed)</option>
                <option value="direct_post">Direct Post (Requires audited app)</option>
              </select>
            </div>
          )}
        </div>

        {error && (
          <div className="rounded-xl bg-rose-950/60 border border-rose-800 px-3.5 py-2.5 text-sm text-rose-200">
            {error}
          </div>
        )}
        {success && (
          <div className="rounded-xl bg-emerald-950/60 border border-emerald-800 px-3.5 py-2.5 text-sm text-emerald-200">
            {success}
          </div>
        )}

        <div className="flex justify-end pt-1">
          <button
            type="button"
            disabled={uploading || submitting}
            onClick={() => void handleSubmit()}
            className="btn-brand inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm cursor-pointer"
          >
            <Sparkles className="w-4 h-4" />
            {submitting ? 'Scheduling...' : 'Schedule Post'}
          </button>
        </div>
      </div>
    </div>
  );
}
