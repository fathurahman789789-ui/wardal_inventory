"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Image from "next/image";

const menuGroups = [
  {
    title: "MENU UTAMA",
    items: [
      { label: "Dashboard", href: "/", icon: "grid" },
    ],
  },
  {
    title: "MANAJEMEN INVENTARIS",
    items: [
      { label: "Produk", href: "/products", icon: "box" },
      { label: "Kategori", href: "/categories", icon: "tag" },
      { label: "Supplier", href: "/suppliers", icon: "truck" },
    ],
  },
  {
    title: "TRANSAKSI",
    items: [
      { label: "Pembelian", href: "/purchases", icon: "cart" },
      { label: "Penerimaan Barang", href: "/good-receipts", icon: "package" },
      { label: "Penjualan", href: "/sales", icon: "receipt" },
      { label: "Barang Keluar", href: "/stock-issues", icon: "arrow-up" },
      { label: "Stock Opname", href: "/stock-opnames", icon: "clipboard" },
    ],
  },
  {
    title: "LAINNYA",
    items: [
      { label: "Laporan", href: "/reports", icon: "chart" },
      { label: "Pengguna", href: "/users", icon: "users", adminOnly: true },
      { label: "Audit Log", href: "/audit-logs", icon: "history", adminOnly: true },
    ],
  },
];

function MenuIcon({ name, className = "h-[18px] w-[18px]" }) {
  const common = {
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.8,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  const paths = {
    grid: (
      <>
        <rect x="3" y="3" width="7" height="7" rx="1.5" />
        <rect x="14" y="3" width="7" height="7" rx="1.5" />
        <rect x="3" y="14" width="7" height="7" rx="1.5" />
        <rect x="14" y="14" width="7" height="7" rx="1.5" />
      </>
    ),
    box: (
      <>
        <path d="m12 3 8.5 4.9v8.2L12 21l-8.5-4.9V7.9L12 3Z" />
        <path d="m3.5 7.9 8.5 4.9 8.5-4.9M12 12.8V21" />
      </>
    ),
    tag: (
      <>
        <path d="M20.59 13.41 13.42 20.58a2 2 0 0 1-2.83 0L3 13V4a1 1 0 0 1 1-1h9l7.59 7.59a2 2 0 0 1 0 2.82Z" />
        <circle cx="7.5" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      </>
    ),
    truck: (
      <>
        <path d="M2.5 6.5h11v10h-11z" />
        <path d="M13.5 9.5h4l3 3.2v3.8h-7z" />
        <circle cx="7" cy="17.5" r="1.8" />
        <circle cx="17.5" cy="17.5" r="1.8" />
      </>
    ),
    cart: (
      <>
        <path d="M3 4h2.2l2.1 10.5a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20.5 7H6" />
        <circle cx="9.2" cy="19.2" r="1.4" />
        <circle cx="17.2" cy="19.2" r="1.4" />
      </>
    ),
    package: (
      <>
        <path d="M4 8h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" />
        <path d="M4 8 6.5 4h11L20 8" />
        <path d="M12 11v6m0 0-3-3m3 3 3-3" />
      </>
    ),
    receipt: (
      <>
        <path d="M5 3h14v18l-2.5-1.8L14 21l-2-1.8L10 21l-2.5-1.8L5 21V3Z" />
        <path d="M9 8h6M9 12h6M9 16h3.5" />
      </>
    ),
    "arrow-up": (
      <>
        <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" />
        <path d="M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1" />
      </>
    ),
    clipboard: (
      <>
        <rect x="5" y="4" width="14" height="17" rx="2" />
        <path d="M9 4.5V3a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v1.5" />
        <path d="m9 12 2 2 4-4M9 17h6" />
      </>
    ),
    chart: (
      <>
        <path d="M4 19V5M4 19h16" />
        <path d="m7.5 14.5 3.5-3.5 3 2.5 5-6" />
        <circle cx="19" cy="7.5" r="1.2" fill="currentColor" stroke="none" />
      </>
    ),
    users: (
      <>
        <circle cx="9.5" cy="8.5" r="3" />
        <path d="M3.5 20a6 6 0 0 1 12 0" />
        <path d="M16 6a2.8 2.8 0 0 1 0 5.5M18 14.2a4.5 4.5 0 0 1 3 4.3" />
      </>
    ),
    history: (
      <>
        <path d="M3.5 12a8.5 8.5 0 1 0 2.6-6.1L3.5 8.5" />
        <path d="M3.5 4v4.5H8" />
        <path d="M12 7.5V12l3 2" />
      </>
    ),
    logout: (
      <>
        <path d="M9 21H5.5A1.5 1.5 0 0 1 4 19.5v-15A1.5 1.5 0 0 1 5.5 3H9" />
        <path d="m16 17 5-5-5-5" />
        <path d="M21 12H9" />
      </>
    ),
    close: (
      <>
        <path d="M18 6 6 18M6 6l12 12" />
      </>
    ),
    menu: (
      <>
        <path d="M4 6h16M4 12h16M4 18h16" />
      </>
    ),
  };

  return <svg {...common}>{paths[name] || paths.grid}</svg>;
}

function getRoleBadge(role) {
  if (role === "ADMIN") {
    return {
      label: "Admin",
      className: "bg-blue-50 text-blue-700 ring-1 ring-inset ring-blue-600/15",
    };
  }
  return {
    label: role ? role.charAt(0).toUpperCase() + role.slice(1).toLowerCase() : "Staff",
    className: "bg-slate-100 text-slate-600 ring-1 ring-inset ring-slate-500/15",
  };
}

function isRouteActive(pathname, href) {
  if (!pathname) return false;
  return href === "/"
    ? pathname === "/"
    : pathname === href || pathname.startsWith(`${href}/`);
}

export default function DashboardShell({ children, session }) {
  const pathname = usePathname();
  const router = useRouter();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState("");

  const roleBadge = getRoleBadge(session?.role);
  const userInitial = session?.name?.trim()?.charAt(0)?.toUpperCase() || "U";

  const activeRouteMeta = useMemo(() => {
    for (const group of menuGroups) {
      for (const item of group.items) {
        if (isRouteActive(pathname, item.href)) {
          return { group: group.title, label: item.label };
        }
      }
    }
    return { group: "WARDAL INVENTORY", label: "Sistem Manajemen Inventaris" };
  }, [pathname]);

  useEffect(() => {
    setSidebarOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!sidebarOpen) return;

    function handleKeyDown(event) {
      if (event.key === "Escape") {
        setSidebarOpen(false);
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [sidebarOpen]);

  async function handleLogout() {
    if (loggingOut) return;

    setLoggingOut(true);
    setLogoutError("");

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error("Logout failed");
      }
      router.replace("/login");
      router.refresh();
    } catch {
      setLoggingOut(false);
      setLogoutError("Gagal keluar. Silakan coba kembali.");
    }
  }

  return (
    <div className="min-h-screen bg-[#f4f6fb] text-slate-800 antialiased">
      {/* Mobile backdrop */}
      <div
        aria-hidden={!sidebarOpen}
        onClick={() => setSidebarOpen(false)}
        className={`fixed inset-0 z-40 bg-slate-950/40 backdrop-blur-[2px] transition-opacity duration-200 lg:hidden ${
          sidebarOpen ? "opacity-100" : "pointer-events-none opacity-0"
        }`}
      />

      {/* Sidebar */}
      <aside
        aria-label="Navigasi utama"
        className={`fixed inset-y-0 left-0 z-50 flex w-[264px] flex-col border-r border-slate-200/80 bg-white shadow-xl shadow-slate-900/10 transition-transform duration-200 ease-out lg:translate-x-0 lg:shadow-none ${
          sidebarOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        {/* Brand */}
        <div className="flex h-[72px] shrink-0 items-center justify-between border-b border-slate-100 px-5">
          <Link
            href="/"
            className="flex items-center gap-3"
          >
            <Image
              src="images/wardal-icon.svg"
              alt="Logo Wardal Inventory"
              width={40}
              height={40}
              className="h-10 w-10 shrink-0 rounded-xl object-contain"
            />
            <div className="min-w-0">
              <p className="text-[18px] font-bold leading-tight tracking-tight text-slate-900">
                Wardal
              </p>
              <p className="text-[10px] font-semibold tracking-[0.12em] text-slate-400">
                INVENTORY SYSTEM
              </p>
            </div>
          </Link>

          <button
            type="button"
            aria-label="Tutup menu"
            onClick={() => setSidebarOpen(false)}
            className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-slate-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 lg:hidden"
          >
            <MenuIcon name="close" className="h-5 w-5" />
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 space-y-6 overflow-y-auto px-3.5 py-5">
          {menuGroups.map((group) => {
            const visibleItems = group.items.filter(
              (item) => !item.adminOnly || session?.role === "ADMIN"
            );

            if (visibleItems.length === 0) return null;

            return (
              <div key={group.title}>
                <p className="mb-2 px-3 text-[10px] font-bold tracking-[0.14em] text-slate-400">
                  {group.title}
                </p>

                <div className="space-y-0.5">
                  {visibleItems.map((item) => {
                    const active = isRouteActive(pathname, item.href);

                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        aria-current={active ? "page" : undefined}
                        onClick={() => setSidebarOpen(false)}
                        className={`group relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-[13.5px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 ${
                          active
                            ? "bg-blue-50/90 text-blue-700 shadow-[inset_0_0_0_1px_rgba(37,99,235,0.12)]"
                            : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                        }`}
                      >
                        {active && (
                          <span className="absolute left-0 top-1/2 h-5 w-1 -translate-y-1/2 rounded-r-full bg-blue-600" />
                        )}
                        <span
                          className={`shrink-0 transition-colors ${
                            active
                              ? "text-blue-600"
                              : "text-slate-400 group-hover:text-slate-600"
                          }`}
                        >
                          <MenuIcon name={item.icon} />
                        </span>
                        <span className="truncate">{item.label}</span>
                      </Link>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </nav>

        {/* User Footer */}
        <div className="shrink-0 border-t border-slate-100 p-3.5">
          {logoutError && (
            <div className="mb-2.5 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-[11px] font-medium text-red-600">
              {logoutError}
            </div>
          )}

          <div className="flex items-center gap-3 rounded-xl border border-slate-200/70 bg-slate-50/80 p-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-blue-100 to-indigo-100 text-base font-bold text-blue-700 ring-1 ring-inset ring-blue-600/10">
              {userInitial}
            </div>
            <div className="min-w-0 flex-1">
              <p className="truncate text-xs font-semibold text-slate-800">
                {session?.name || "Pengguna"}
              </p>
              <span
                className={`mt-0.5 inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${roleBadge.className}`}
              >
                {roleBadge.label}
              </span>
            </div>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              title="Keluar dari akun"
              aria-label="Keluar dari akun"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 transition hover:bg-red-50 hover:text-red-600 hover: cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/40 disabled:cursor-not-allowed disabled:opacity-50"
            >
              {loggingOut ? (
                <span className="h-4 w-4 animate-spin rounded-full border-2 border-slate-300 border-t-slate-600" />
              ) : (
                <MenuIcon name="logout" className="h-[17px] w-[17px]" />
              )}
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex min-h-screen flex-col lg:pl-[264px]">
        <header className="sticky top-0 z-30 flex h-[72px] items-center justify-between gap-4 border-b border-slate-200/80 bg-white/85 px-4 backdrop-blur-md sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setSidebarOpen(true)}
              aria-label="Buka menu navigasi"
              aria-expanded={sidebarOpen}
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-slate-200/80 bg-white text-slate-600 shadow-sm transition hover:bg-slate-50 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500/40 lg:hidden"
            >
              <MenuIcon name="menu" className="h-5 w-5" />
            </button>

            <div className="min-w-0">
              <div className="hidden items-center gap-1.5 text-[11px] font-medium text-slate-400 sm:flex">
                <span>Wardal</span>
                <span>/</span>
                <span className="truncate">{activeRouteMeta.group.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase())}</span>
              </div>
              <p className="truncate text-sm font-bold text-slate-900 sm:text-[15px]">
                {activeRouteMeta.label}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-3">
            <div className="hidden text-right sm:block">
              <div className="flex items-center justify-end gap-2">
                <p className="max-w-[280px] truncate text-xs font-semibold text-slate-800">
                  {session?.name || "Pengguna"}
                </p>
                <span
                  className={`inline-flex items-center rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${roleBadge.className}`}
                >
                  {roleBadge.label}
                </span>
              </div>
              {session?.email && (
                <p className="max-w-[220px] truncate text-[11px] text-slate-400">
                  {session.email}
                </p>
              )}
            </div>
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-linear-to-br from-blue-600 to-indigo-600 text-base font-bold text-white shadow-sm shadow-blue-600/20">
              {userInitial}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1520px] flex-1 p-4 sm:p-6 lg:p-8">
          {children}
        </main>
      </div>
    </div>
  );
}
