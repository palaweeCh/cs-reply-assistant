import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, NavLink, Outlet, useLocation } from "react-router";
import { BRAND, SHOP_NAME } from "../../lib/brand";
import { cx } from "../../lib/cx";
import { useAdminAuth } from "../../state/AdminAuth";
import {
  ChartIcon,
  ChatIcon,
  DocumentIcon,
  GaugeIcon,
  InfoBookIcon,
  KeyIcon,
  ListIcon,
  LockIcon,
  MenuIcon,
  ReviewIcon,
  XIcon,
} from "../ui/icons";
import { SkeletonRows } from "../ui/Skeleton";
import { AdminTokenDialog } from "./AdminTokenDialog";


interface NavItem {
  to: string;
  label: string;
  icon: ReactNode;
  end?: boolean;
}

const NAV: { heading: string; items: NavItem[] }[] = [
  {
    heading: "ใช้งาน",
    items: [{ to: "/", label: "ตอบลูกค้า", icon: <ChatIcon />, end: true }],
  },
  {
    heading: "หลังบ้าน (ดูได้ทุกคน)",
    items: [
      { to: "/admin", label: "ภาพรวมระบบ", icon: <GaugeIcon />, end: true },
      { to: "/admin/documents", label: "เอกสาร", icon: <DocumentIcon /> },
      { to: "/admin/review", label: "คิวตรวจแชท", icon: <ReviewIcon /> },
      { to: "/admin/eval", label: "ผลทดสอบความแม่นยำ", icon: <ChartIcon /> },
      { to: "/admin/queries", label: "ประวัติคำถาม", icon: <ListIcon /> },
    ],
  },
  {
    heading: "เกี่ยวกับ",
    items: [{ to: "/about", label: "ระบบนี้ทำงานอย่างไร", icon: <InfoBookIcon /> }],
  },
];

function Brand() {
  return (
    <Link to="/" className="flex items-center gap-2.5 rounded-lg">
      <span className="grid size-8 place-items-center rounded-lg bg-accent text-on-accent" aria-hidden="true">
        <svg viewBox="0 0 24 24" className="size-5" fill="currentColor">
          <path d="M4 7a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-6l-4.5 4v-4H7a3 3 0 0 1-3-3z" />
        </svg>
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold text-ink">{BRAND}</span>
        <span className="block text-xs text-ink-3">{SHOP_NAME} · เดโม</span>
      </span>
    </Link>
  );
}

function NavList({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <nav aria-label="เมนูหลัก" className="space-y-6">
      {NAV.map((group) => (
        <div key={group.heading}>
          <p className="mb-1.5 px-3 text-xs font-medium text-ink-3">{group.heading}</p>
          <ul className="space-y-0.5">
            {group.items.map((item) => (
              <li key={item.to}>
                <NavLink
                  to={item.to}
                  end={item.end}
                  onClick={onNavigate}
                  className={({ isActive }) =>
                    cx(
                      "flex items-center gap-2.5 rounded-lg px-3 py-2 text-[15px] transition-colors",
                      isActive ? "bg-accent-soft font-medium text-accent-ink" : "text-ink-2 hover:bg-subtle hover:text-ink",
                    )
                  }
                >
                  {item.icon}
                  {item.label}
                </NavLink>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </nav>
  );
}

function AdminStatus() {
  const auth = useAdminAuth();
  return (
    <div className="rounded-xl border border-line bg-subtle p-3 text-sm">
      <p className="flex items-center gap-1.5 font-medium text-ink">
        {auth.isAdmin ? <KeyIcon className="size-4 text-good-ink" /> : <LockIcon className="size-4 text-ink-3" />}
        {auth.isAdmin ? "โหมดผู้ดูแล" : auth.checking ? "กำลังตรวจ token..." : "โหมดดูอย่างเดียว"}
      </p>
      <p className="mt-0.5 text-xs text-ink-3">
        {auth.isAdmin ? "อนุมัติหรือปฏิเสธรายการในคิวตรวจแชทได้" : "ทุกหน้าเปิดดูได้ การอนุมัติต้องใช้ admin token"}
      </p>
      <button type="button" onClick={auth.openDialog} className="mt-2 text-xs font-medium text-accent-ink underline-offset-2 hover:underline">
        {auth.isAdmin ? "จัดการ token" : "ใส่ admin token"}
      </button>
    </div>
  );
}

export function DemoBanner() {
  return (
    <div className="border-b border-line bg-surface">
      <p className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-2 px-4 py-2 text-sm text-ink-2 sm:px-6 lg:px-8">
        <span className="rounded-md bg-warn-soft px-1.5 text-xs font-medium text-warn-ink">เดโม</span>
        <span>ข้อมูลทั้งหมดเป็นข้อมูลสมมติ ทั้งร้าน สินค้า คำสั่งซื้อ ชื่อคน และเบอร์โทร</span>
        <Link to="/about" className="font-medium text-accent-ink underline-offset-2 hover:underline">
          ดูว่าระบบทำงานอย่างไร
        </Link>
      </p>
    </div>
  );
}

export function AppShell() {
  const [menuOpen, setMenuOpen] = useState(false);
  const location = useLocation();

  const firstRender = useRef(true);
  useEffect(() => {
    setMenuOpen(false);
    const current = NAV.flatMap((g) => g.items)
      .filter((item) => (item.end ? location.pathname === item.to : location.pathname.startsWith(item.to)))
      .sort((a, b) => b.to.length - a.to.length)[0];
    document.title = `${current?.label ?? BRAND} · ${SHOP_NAME} (เดโม)`;
    if (firstRender.current) {
      firstRender.current = false;
      return;
    }
    // Move to the top and put focus on the new page for keyboard and screen-reader users.
    if (!location.hash) window.scrollTo(0, 0);
    document.getElementById("main")?.focus({ preventScroll: true });
  }, [location.pathname, location.hash]);

  useEffect(() => {
    if (!menuOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMenuOpen(false);
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [menuOpen]);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[260px_minmax(0,1fr)]">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-accent px-3 py-2 text-on-accent focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        ข้ามไปเนื้อหาหลัก
      </a>

      {/* Desktop sidebar */}
      <aside className="hidden border-r border-line bg-surface lg:sticky lg:top-0 lg:flex lg:h-dvh lg:flex-col lg:gap-6 lg:overflow-y-auto lg:p-4">
        <div className="px-1 pt-1">
          <Brand />
        </div>
        <NavList />
        <div className="mt-auto">
          <AdminStatus />
        </div>
      </aside>

      {/* Mobile top bar */}
      <div className="sticky top-0 z-30 flex items-center justify-between border-b border-line bg-surface/95 px-4 py-2.5 backdrop-blur lg:hidden">
        <Brand />
        <button
          type="button"
          onClick={() => setMenuOpen(true)}
          aria-expanded={menuOpen}
          aria-controls="mobile-nav"
          className="rounded-lg p-2 text-ink-2 hover:bg-subtle"
        >
          <MenuIcon className="size-5" />
          <span className="sr-only">เปิดเมนู</span>
        </button>
      </div>

      {menuOpen ? (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setMenuOpen(false)} aria-hidden="true" />
          <div
            id="mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-label="เมนู"
            className="absolute inset-y-0 left-0 flex w-[84%] max-w-xs flex-col gap-6 overflow-y-auto bg-surface p-4 shadow-pop"
          >
            <div className="flex items-center justify-between">
              <Brand />
              <button
                type="button"
                onClick={() => setMenuOpen(false)}
                className="rounded-lg p-2 text-ink-2 hover:bg-subtle"
                autoFocus
              >
                <XIcon className="size-5" />
                <span className="sr-only">ปิดเมนู</span>
              </button>
            </div>
            <NavList onNavigate={() => setMenuOpen(false)} />
            <div className="mt-auto">
              <AdminStatus />
            </div>
          </div>
        </div>
      ) : null}

      <div className="min-w-0">
        <DemoBanner />
        <main id="main" tabIndex={-1} className="mx-auto max-w-6xl px-4 py-6 outline-none sm:px-6 sm:py-8 lg:px-8">
          {/* Admin and About pages are lazy chunks: keep the shell and show a placeholder while one loads. */}
          <Suspense
            fallback={
              <div className="card p-5">
                <SkeletonRows rows={6} />
              </div>
            }
          >
            <Outlet />
          </Suspense>
        </main>
      </div>
      <AdminTokenDialog />
    </div>
  );
}
