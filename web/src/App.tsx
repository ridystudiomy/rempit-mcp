import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { Calendar, Clock, Flame, Link2, LogOut, PenSquare } from 'lucide-react';
import { AccountsPanel } from './components/AccountsPanel';
import { CalendarView } from './components/CalendarView';
import { Composer } from './components/Composer';
import { QueueList } from './components/QueueList';
import {
  listAccounts,
  listPosts,
  type ConnectedAccount,
  type ScheduledPost,
} from './lib/api';
import {
  auth,
  isFirebaseConfigured,
  signInWithGoogle,
  signOutUser,
} from './lib/firebase';

type Tab = 'composer' | 'queue' | 'calendar' | 'accounts';

export default function App() {
  const [tab, setTab] = useState<Tab>(() => {
    const param = new URLSearchParams(window.location.search).get('tab');
    if (param === 'queue' || param === 'calendar' || param === 'accounts') return param;
    return 'composer';
  });
  const [user, setUser] = useState<User | null>(null);
  const [accounts, setAccounts] = useState<ConnectedAccount[]>([]);
  const [posts, setPosts] = useState<ScheduledPost[]>([]);

  useEffect(() => {
    if (!auth) return;
    return onAuthStateChanged(auth, (u) => setUser(u));
  }, []);

  const refreshData = useCallback(async () => {
    if (!user) return;
    const [accs, postList] = await Promise.all([listAccounts(), listPosts()]);
    setAccounts(accs);
    setPosts(postList);
  }, [user]);

  useEffect(() => {
    void refreshData();
  }, [refreshData]);

  const navItems: Array<{ id: Tab; label: string; icon: typeof PenSquare; badge?: number }> = [
    { id: 'composer', label: 'Composer', icon: PenSquare },
    { id: 'queue', label: 'Queue', icon: Clock, badge: posts.filter((p) => p.status === 'queued' || p.status === 'processing').length },
    { id: 'calendar', label: 'Calendar', icon: Calendar },
    { id: 'accounts', label: 'Accounts', icon: Link2, badge: accounts.length },
  ];

  if (!isFirebaseConfigured) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] p-6">
        <div className="max-w-md surface-card p-6 space-y-3">
          <h1 className="text-xl font-bold text-brand">Rempit-mcp Setup</h1>
          <p className="text-sm text-[var(--color-muted)]">
            Copy <code className="text-[var(--color-amber)]">web/.env.example</code> to{' '}
            <code className="text-[var(--color-amber)]">web/.env.local</code> and add your Firebase Web
            config and Cloud Functions base URL.
          </p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-[var(--color-bg)] p-6">
        <div className="max-w-sm w-full surface-card p-7 text-center space-y-5 shadow-2xl shadow-black/40">
          <div className="w-12 h-12 rounded-2xl mx-auto flex items-center justify-center bg-[#ff7a00]/15 border border-[#ff7a00]/40 shadow-lg shadow-[#ff7a00]/20">
            <Flame className="w-6 h-6 text-[var(--color-accent)]" />
          </div>
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-brand">Rempit-mcp</h1>
            <p className="text-sm text-[var(--color-muted)] mt-1">
              Sign in with your allowlisted Google account to manage scheduled posts.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void signInWithGoogle()}
            className="btn-brand w-full py-2.5 rounded-xl text-sm cursor-pointer"
          >
            Sign in with Google
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex bg-[var(--color-bg)] text-[var(--color-ink)]">
      <aside className="w-64 border-r border-[var(--color-line)] bg-[var(--color-bg)] p-4 flex flex-col justify-between shrink-0">
        <div className="space-y-1.5">
          <div className="flex items-center gap-3 px-3 py-2.5 mb-5">
            <div className="w-9 h-9 rounded-xl flex items-center justify-center bg-[#ff7a00]/15 border border-[#ff7a00]/40 shadow-md shadow-[#ff7a00]/20">
              <Flame className="w-5 h-5 text-[var(--color-accent)]" />
            </div>
            <div>
              <h1 className="text-lg font-extrabold tracking-tight text-brand leading-none">
                Rempit-mcp
              </h1>
              <p className="text-[11px] text-[var(--color-muted)] mt-1">
                FB &middot; IG &middot; Threads &middot; TikTok
              </p>
            </div>
          </div>

          {navItems.map(({ id, label, icon: Icon, badge }) => {
            const active = tab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-sm font-semibold transition cursor-pointer ${
                  active
                    ? 'bg-[var(--color-card-2)] text-white border border-[#ff7a00]/50 shadow-sm shadow-[#ff7a00]/10'
                    : 'text-[var(--color-muted)] hover:bg-[var(--color-card)] hover:text-white border border-transparent'
                }`}
              >
                <span className="flex items-center gap-3">
                  <Icon
                    className={`w-4 h-4 ${active ? 'text-[var(--color-accent)]' : ''}`}
                  />
                  {label}
                </span>
                {typeof badge === 'number' && badge > 0 && (
                  <span className="px-2 py-0.5 rounded-full text-[11px] bg-[#ff7a00]/15 text-[var(--color-amber)]">
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          onClick={() => void signOutUser()}
          className="flex items-center gap-2 px-3 py-2.5 rounded-xl text-xs text-[var(--color-muted)] hover:bg-[var(--color-card)] hover:text-white transition truncate cursor-pointer"
        >
          <LogOut className="w-4 h-4 shrink-0" />
          <span className="truncate">{user.email}</span>
        </button>
      </aside>

      <main className="flex-1 p-8 overflow-y-auto">
        <div className="max-w-4xl mx-auto space-y-6">
          <div className="flex items-center justify-between border-b border-[var(--color-line)] pb-4">
            <h2 className="text-2xl font-bold capitalize tracking-tight text-white">{tab}</h2>
            <span className="text-xs text-[var(--color-muted)]">
              {accounts.length} connected &middot; {posts.length} posts
            </span>
          </div>

          {tab === 'composer' && (
            <Composer accounts={accounts} onCreated={() => void refreshData()} />
          )}
          {tab === 'queue' && (
            <QueueList posts={posts} onRefresh={() => void refreshData()} />
          )}
          {tab === 'calendar' && <CalendarView posts={posts} />}
          {tab === 'accounts' && (
            <AccountsPanel accounts={accounts} onRefresh={() => void refreshData()} />
          )}
        </div>
      </main>
    </div>
  );
}
