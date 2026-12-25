import type { ScheduledPost } from '../lib/api';
import { getPostTypeLabel, getTargetPostTypeLabel, PLATFORM_PILL_STYLE } from '../lib/postMeta';

interface Props {
  posts: ScheduledPost[];
}

export function CalendarView({ posts }: Props) {
  const grouped = posts.reduce<Record<string, ScheduledPost[]>>((acc, post) => {
    const day = new Date(post.scheduledAt).toLocaleDateString(undefined, {
      weekday: 'short',
      year: 'numeric',
      month: 'short',
      day: 'numeric',
    });
    acc[day] = acc[day] ?? [];
    acc[day].push(post);
    return acc;
  }, {});

  const days = Object.entries(grouped);
  if (days.length === 0) {
    return (
      <div className="surface-card p-10 text-center text-sm text-[var(--color-muted)]">
        Your calendar is empty. Schedule a post in Composer or via Claude Desktop MCP.
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {days.map(([day, items]) => (
        <div key={day} className="surface-card p-5">
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-[var(--color-amber)]">
              {day}
            </h3>
            <span className="text-xs text-[var(--color-muted)]">
              {items.length} {items.length === 1 ? 'post' : 'posts'}
            </span>
          </div>
          <div className="space-y-2.5">
            {items.map((p) => (
              <div
                key={p.id}
                className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[var(--color-bg)] border border-[var(--color-line)] rounded-xl px-3.5 py-2.5 text-sm"
              >
                <div className="space-y-1.5 min-w-0">
                  <p className="truncate text-white">{p.caption}</p>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] px-2 py-0.5 rounded bg-[var(--color-card)] text-[var(--color-muted)] border border-[var(--color-line)]">
                      {getPostTypeLabel(p)}
                    </span>
                    {(p.targets ?? []).map((t) => (
                      <span
                        key={t.id}
                        className={`text-[11px] px-2 py-0.5 rounded font-semibold capitalize ${PLATFORM_PILL_STYLE[t.platform]}`}
                      >
                        {t.platform} &middot; {getTargetPostTypeLabel(t, p)}
                      </span>
                    ))}
                  </div>
                </div>
                <span className="text-xs text-[var(--color-muted)] shrink-0 capitalize">
                  {new Date(p.scheduledAt).toLocaleTimeString([], {
                    hour: '2-digit',
                    minute: '2-digit',
                  })}{' '}
                  &middot; {p.status}
                </span>
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}
