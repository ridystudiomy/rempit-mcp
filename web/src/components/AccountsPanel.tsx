import { useState } from 'react';
import { ExternalLink, Trash2 } from 'lucide-react';
import { deleteAccount, startOAuth, type ConnectedAccount, type Platform } from '../lib/api';

interface Props {
  accounts: ConnectedAccount[];
  onRefresh: () => void;
}

const PLATFORM_BADGE: Record<Platform, string> = {
  facebook: 'text-[#7aa2ff]',
  instagram: 'text-[#ff7a00]',
  threads: 'text-[#f5f7fa]',
  tiktok: 'text-[#00f2ea]',
};

export function AccountsPanel({ accounts, onRefresh }: Props) {
  const [loadingPlatform, setLoadingPlatform] = useState<string | null>(null);
  const [error, setError] = useState('');

  async function handleConnect(platform: 'meta' | 'threads' | 'tiktok') {
    setError('');
    setLoadingPlatform(platform);
    try {
      const authUrl = await startOAuth(platform);
      window.location.href = authUrl;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'OAuth start failed');
      setLoadingPlatform(null);
    }
  }

  async function handleDisconnect(id: string) {
    await deleteAccount(id);
    onRefresh();
  }

  return (
    <div className="space-y-6">
      <div className="surface-card p-6">
        <h3 className="text-sm font-semibold text-white mb-3">Connect Social Accounts</h3>
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            disabled={loadingPlatform !== null}
            onClick={() => void handleConnect('meta')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#2d6bff] hover:brightness-110 text-sm font-semibold text-white transition cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            Connect Facebook + Instagram
          </button>
          <button
            type="button"
            disabled={loadingPlatform !== null}
            onClick={() => void handleConnect('threads')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[var(--color-card-2)] border border-[var(--color-line-strong)] hover:border-[var(--color-amber)] text-sm font-semibold text-white transition cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            Connect Threads
          </button>
          <button
            type="button"
            disabled={loadingPlatform !== null}
            onClick={() => void handleConnect('tiktok')}
            className="btn-brand inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm cursor-pointer"
          >
            <ExternalLink className="w-4 h-4" />
            Connect TikTok
          </button>
        </div>
        {error && <p className="text-sm text-rose-400 mt-3">{error}</p>}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {accounts.map((acc) => {
          const daysLeft = Math.max(
            0,
            Math.ceil((Date.parse(acc.tokenExpiresAt) - Date.now()) / (24 * 3600 * 1000)),
          );
          return (
            <div
              key={acc.id}
              className="surface-card p-4 flex items-center justify-between gap-3 hover:border-[var(--color-line-strong)] transition"
            >
              <div className="flex items-center gap-3 min-w-0">
                {acc.avatarUrl ? (
                  <img
                    src={acc.avatarUrl}
                    alt={acc.displayName}
                    className="w-10 h-10 rounded-full object-cover border border-[var(--color-line)] shrink-0"
                  />
                ) : (
                  <div className="w-10 h-10 rounded-full bg-[var(--color-card-2)] border border-[var(--color-line)] flex items-center justify-center text-sm font-bold text-[var(--color-amber)] shrink-0 uppercase">
                    {acc.platform[0]}
                  </div>
                )}
                <div className="min-w-0">
                  <p className={`text-[11px] uppercase tracking-wider font-bold ${PLATFORM_BADGE[acc.platform]}`}>
                    {acc.platform}
                  </p>
                  <p className="text-sm font-semibold text-white truncate">{acc.displayName}</p>
                  <p className="text-xs text-[var(--color-muted)] mt-0.5 flex items-center gap-1.5">
                    <span
                      className={`inline-block w-1.5 h-1.5 rounded-full ${
                        acc.status === 'active' ? 'bg-emerald-400' : 'bg-rose-400'
                      }`}
                    />
                    {acc.status} &middot; {daysLeft}d left
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void handleDisconnect(acc.id)}
                className="p-2 rounded-lg bg-[var(--color-card-2)] hover:bg-rose-950 text-[var(--color-muted)] hover:text-rose-300 transition shrink-0"
                title="Disconnect account"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
