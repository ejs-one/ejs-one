import { useEffect, useState, type ReactNode } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { ROUTES, SCHOOL, type AppNotification } from '@sunnydaleone/shared';
import { useAuth } from '@/context/AuthContext';
import { supabase } from '@/lib/supabase';
import { REGISTER_APP_URL } from '@/lib/apps';
import { Button } from '@/components/ui';

/**
 * Hand-drawn stroke icons (Feather-style, 24px grid).
 *
 * The bottom tab bar is the primary navigation on a phone, and emoji render
 * differently on every device — the 🔔 on one Android is a different bell on
 * the next. SVG keeps the bar identical everywhere and needs no icon package.
 */
const ICONS = {
  home: <path d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" />,
  clipboard: (
    <>
      <path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2" />
      <rect x="8" y="2" width="8" height="4" rx="1" />
      <path d="M9 12h6M9 16h4" />
    </>
  ),
  alert: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v6" />
      <path d="M12 16.5h.01" />
    </>
  ),
  chat: (
    <path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.5 8.5 8.5 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 8.5-8.5 8.38 8.38 0 0 1 8.5 8.5z" />
  ),
  book: (
    <>
      <path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20" />
      <path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z" />
    </>
  ),
  megaphone: (
    <>
      <path d="M11 5L6 9H2v6h4l5 4z" />
      <path d="M15.5 8.5a5 5 0 0 1 0 7" />
      <path d="M18.5 5.5a9 9 0 0 1 0 13" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="4" width="18" height="18" rx="2" />
      <path d="M16 2v4M8 2v4M3 10h18" />
    </>
  ),
  users: (
    <>
      <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" />
      <circle cx="9" cy="7" r="4" />
      <path d="M23 21v-2a4 4 0 0 0-3-3.87" />
      <path d="M16 3.13a4 4 0 0 1 0 7.75" />
    </>
  ),
  heart: (
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  ),
  shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z" />,
  bell: (
    <>
      <path d="M18 8A6 6 0 0 0 6 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 0 1-3.46 0" />
    </>
  ),
  more: (
    <>
      <circle cx="5" cy="12" r="1.6" fill="currentColor" />
      <circle cx="12" cy="12" r="1.6" fill="currentColor" />
      <circle cx="19" cy="12" r="1.6" fill="currentColor" />
    </>
  ),
  close: <path d="M18 6L6 18M6 6l12 12" />,
  chevron: <path d="M9 18l6-6-6-6" />,
  card: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="2" />
      <path d="M2 10h20" />
    </>
  ),
  log: (
    <>
      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
      <path d="M14 2v6h6M16 13H8M16 17H8M10 9H8" />
    </>
  ),
} satisfies Record<string, ReactNode>;

type IconName = keyof typeof ICONS;

function Icon({ name, className = 'h-5 w-5' }: { name: IconName; className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={className}
    >
      {ICONS[name]}
    </svg>
  );
}

interface NavItem {
  to: string;
  label: string;
  /** Short label for the bottom tab bar, where width is scarce. */
  short: string;
  icon: IconName;
  end?: boolean;
  parentOnly?: boolean;
}

const NAV: NavItem[] = [
  { to: '/', label: 'Home', short: 'Home', icon: 'home', end: true },
  { to: ROUTES.announcements, label: 'Announcements', short: 'News', icon: 'megaphone' },
  { to: ROUTES.messages, label: 'Messages', short: 'Messages', icon: 'chat' },
  { to: ROUTES.attendance, label: 'Attendance', short: 'Attendance', icon: 'clipboard' },
  { to: ROUTES.assignments, label: 'Homework', short: 'Homework', icon: 'book' },
  { to: ROUTES.events, label: 'Events', short: 'Events', icon: 'calendar' },
  { to: ROUTES.meetings, label: 'Meetings', short: 'Meetings', icon: 'users' },
  // Parent-only. A learner link is what grants a parent any access at all, so it
  // sits at the top of the list rather than behind a settings screen — with no
  // links a parent has nothing to look at, and this is the one thing they can act
  // on. Staff never see it; they use the register portal's admin queue instead.
  { to: ROUTES.myChildren, label: 'My Children', short: 'Children', icon: 'heart', parentOnly: true },
  // Parent-only. Reporting an absence is the one thing a parent can do about a
  // child who is already linked, so it sits with the other parent task rather than
  // in the staff section. Staff never see it; they read the queue in the register
  // portal instead.
  { to: ROUTES.reportAbsence, label: 'Report an absence', short: 'Report', icon: 'alert', parentOnly: true },
  // Parent-only. What a family owes is the one money question parents ask
  // most, so it sits with the other parent tasks rather than in a settings
  // screen. Staff never see it; they work in the register portal.
  { to: ROUTES.fees, label: 'School fees', short: 'Fees', icon: 'card', parentOnly: true },
  // Parent-only. A conduct/learner log entry is recorded by staff; parents need
  // to see it and the notification already links here.
  { to: ROUTES.learnerLog, label: 'Learner log', short: 'Log', icon: 'log', parentOnly: true },
];

const ADMIN_ITEM: NavItem = { to: '/admin', label: 'Admin', short: 'Admin', icon: 'shield' };

export function AppShell({ children }: { children: ReactNode }) {
  const { profile, role, signOut } = useAuth();
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [showNotes, setShowNotes] = useState(false);
  const [showMenu, setShowMenu] = useState(false);
  const location = useLocation();

  useEffect(() => {
    supabase
      .from('notifications')
      .select('*')
      .order('created_at', { ascending: false })
      .limit(20)
      .then(({ data }) => setNotifications(data ?? []));

    const channel = supabase
      .channel('notifications')
      .on(
        'postgres_changes',
        { event: 'INSERT', schema: 'public', table: 'notifications' },
        (payload) => {
          setNotifications((prev) => [payload.new as AppNotification, ...prev]);
        }
      )
      .subscribe();

    return () => {
      void supabase.removeChannel(channel);
    };
  }, []);

  // Browsers keep the scroll position across client-side navigations, which on a
  // phone means opening a page halfway down it. Every route change starts at the
  // top and dismisses any open overlay — tapping a tab always lands you at the
  // start of that screen.
  useEffect(() => {
    window.scrollTo(0, 0);
    setShowMenu(false);
    setShowNotes(false);
  }, [location.pathname]);

  const unread = notifications.filter((n) => !n.read_at).length;

  async function openNotification(n: AppNotification) {
    if (!n.read_at) {
      await supabase.from('notifications').update({ read_at: new Date().toISOString() }).eq('id', n.id);
      setNotifications((prev) =>
        prev.map((x) => (x.id === n.id ? { ...x, read_at: new Date().toISOString() } : x))
      );
    }
    window.location.assign(n.link);
  }

  // A parent-only item is hidden from everyone else rather than shown and then
  // refused on the page, so nobody staff-side discovers a route meant for parents.
  const nav = NAV.filter((item) => !item.parentOnly || role === 'parent');

  // The bottom tab bar carries four destinations — a phone app never fits more —
  // and everything else lives behind More. Parents get their one action (report
  // an absence); staff get homework, which is what they check daily.
  const primaryPaths = role === 'parent'
    ? ['/', ROUTES.attendance, ROUTES.reportAbsence, ROUTES.messages]
    : ['/', ROUTES.attendance, ROUTES.assignments, ROUTES.messages];
  const primary = nav.filter((item) => primaryPaths.includes(item.to));
  const menuItems = nav.filter((item) => !primaryPaths.includes(item.to));
  if (role === 'admin') menuItems.push(ADMIN_ITEM);

  return (
    // flex-col so the footer sticks to the bottom of short pages; main takes the
    // remaining height instead of leaving a stray gap above the tab bar.
    <div className="flex min-h-screen flex-col">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white pt-[env(safe-area-inset-top)] md:pt-0">
        <div className="mx-auto flex h-16 max-w-6xl items-center gap-3 px-4 sm:gap-4">
          <NavLink to="/" className="flex items-center gap-3">
            <img
              src="/school-badge.png"
              alt={SCHOOL.shortName}
              className="h-10 w-10 object-contain"
            />
            <span className="flex flex-col leading-tight">
              <span className="text-[15px] font-bold text-slate-900 sm:text-base">
                {SCHOOL.shortName}
              </span>
              <span className="text-xs font-medium text-slate-500">{SCHOOL.appName}</span>
            </span>
          </NavLink>
          <nav className="hidden flex-1 gap-1 md:flex">
            {nav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `rounded px-3 py-1.5 text-sm ${
                    isActive
                      ? 'bg-brand-50 font-medium text-brand-700'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                {item.label}
              </NavLink>
            ))}
            {role === 'admin' && (
              <NavLink
                to="/admin"
                className={({ isActive }) =>
                  `rounded px-3 py-1.5 text-sm ${
                    isActive
                      ? 'bg-brand-50 font-medium text-brand-700'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`
                }
              >
                Admin
              </NavLink>
            )}
          </nav>
          <div className="ml-auto flex items-center gap-2 sm:gap-3">
            <div className="relative">
              <button
                onClick={() => setShowNotes((v) => !v)}
                className="relative rounded p-2 text-slate-600 hover:bg-slate-100"
                aria-label="Notifications"
                aria-expanded={showNotes}
              >
                <Icon name="bell" className="h-6 w-6" />
                {unread > 0 && (
                  <span className="absolute right-0.5 top-0.5 rounded-full bg-red-500 px-1 text-[10px] text-white">
                    {unread}
                  </span>
                )}
              </button>
              {showNotes && (
                <>
                  {/* Tap-outside to dismiss: on a phone there is no hover, so
                      without this the panel stays open over the page. */}
                  <div
                    className="fixed inset-0"
                    onClick={() => setShowNotes(false)}
                    aria-hidden="true"
                  />
                  <div className="absolute right-0 z-10 mt-2 w-80 max-w-[calc(100vw_-_1.5rem)] rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
                    {notifications.length === 0 && (
                      <p className="p-2 text-sm text-slate-500">No notifications yet.</p>
                    )}
                    {notifications.map((n) => (
                      <button
                        key={n.id}
                        onClick={() => void openNotification(n)}
                        className={`block w-full rounded p-2 text-left text-sm hover:bg-slate-50 ${
                          n.read_at ? 'text-slate-500' : 'font-medium text-slate-800'
                        }`}
                      >
                        <span className="block">{n.title}</span>
                        <span className="block text-xs font-normal text-slate-500">{n.body}</span>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
            <span className="hidden text-sm text-slate-600 sm:block">
              {profile?.full_name} <span className="text-slate-400">({role})</span>
            </span>
            {/* Phones keep sign-out in the More sheet so the header fits a
                320px screen; it stays in the header from sm up. */}
            <button
              onClick={() => void signOut()}
              className="hidden rounded border border-slate-200 px-3 py-1.5 text-sm text-slate-600 hover:bg-slate-50 sm:block"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-6">{children}</main>
      <footer className="border-t border-slate-200 bg-white pb-16 md:pb-0">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-2 px-4 py-3 text-xs text-slate-500 sm:flex-row">
          <span>© 2026 {SCHOOL.shortName} · {SCHOOL.appName}</span>
          <span>
            Staff &amp; prefects:{' '}
            <a
              href={REGISTER_APP_URL}
              target="_blank"
              rel="noreferrer"
              className="font-medium text-brand-700 hover:underline"
            >
              Register portal ↗
            </a>
          </span>
        </div>
      </footer>

      {/* Bottom tab bar — the primary navigation below md, replacing the old
          horizontal scroll strip. Thumb-reachable, 56px tall, with the iOS
          home-indicator area padded via env(). */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        <div className="flex">
          {primary.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              className={({ isActive }) =>
                `flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 pb-1 pt-1.5 text-[11px] leading-tight ${
                  isActive ? 'font-semibold text-brand-700' : 'text-slate-500'
                }`
              }
            >
              <Icon name={item.icon} className="h-5 w-5" />
              <span>{item.short}</span>
            </NavLink>
          ))}
          <button
            onClick={() => setShowMenu(true)}
            className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 px-1 pb-1 pt-1.5 text-[11px] leading-tight text-slate-500"
          >
            <Icon name="more" className="h-5 w-5" />
            <span>More</span>
          </button>
        </div>
      </nav>

      {/* Everything that does not fit the tab bar, plus the signed-in identity
          and sign-out, in a bottom sheet that matches how phones menus work.
          md:hidden so a resize-to-desktop can never leave the overlay behind. */}
      {showMenu && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div
            className="absolute inset-0 bg-slate-900/40"
            onClick={() => setShowMenu(false)}
            aria-hidden="true"
          />
          <div className="absolute inset-x-0 bottom-0 max-h-[85vh] overflow-y-auto border-t border-slate-200 bg-white pb-[env(safe-area-inset-bottom)] shadow-2xl">
            <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-900">
                  {profile?.full_name}
                </p>
                <p className="truncate text-xs text-slate-500">
                  {profile?.email ? `${profile.email} · ` : ''}
                  {role}
                </p>
              </div>
              <button
                onClick={() => setShowMenu(false)}
                aria-label="Close menu"
                className="shrink-0 rounded p-2 text-slate-500 hover:bg-slate-100"
              >
                <Icon name="close" className="h-5 w-5" />
              </button>
            </div>
            <nav className="py-1" aria-label="More">
              {menuItems.map((item) => (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  onClick={() => setShowMenu(false)}
                  className={({ isActive }) =>
                    `flex items-center gap-3 px-4 py-3 text-base ${
                      isActive
                        ? 'bg-brand-50 font-semibold text-brand-700'
                        : 'text-slate-700 hover:bg-slate-50'
                    }`
                  }
                >
                  <Icon name={item.icon} className="h-5 w-5 text-slate-400" />
                  <span className="flex-1">{item.label}</span>
                  <Icon name="chevron" className="h-4 w-4 text-slate-300" />
                </NavLink>
              ))}
            </nav>
            <div className="border-t border-slate-200 px-4 py-4">
              <Button
                variant="secondary"
                className="w-full"
                onClick={() => {
                  setShowMenu(false);
                  void signOut();
                }}
              >
                Sign out
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
