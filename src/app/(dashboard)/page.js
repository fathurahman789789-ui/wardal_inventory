"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import AnalyticsOverview from "./components/AnalyticsOverview";
import "./components/dashboard.css";

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value || 0));
}

function formatCurrency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function formatDate(value) {
  if (!value) return "-";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

function formatPercent(value) {
  if (!Number.isFinite(value) || value <= 0) return "0%";
  if (value > 0 && value < 1) return "<1%";
  return `${Math.round(value)}%`;
}

function Icon({ name, size = 16, className = "" }) {
  const common = {
    width: size,
    height: size,
    className,
    viewBox: "0 0 24 24",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.75,
    strokeLinecap: "round",
    strokeLinejoin: "round",
    "aria-hidden": true,
  };

  const paths = {
    cart: (
      <>
        <path d="M3 4h2.2l2.1 10.5a1 1 0 0 0 1 .8h9.2a1 1 0 0 0 1-.8L20.5 7H6" />
        <circle cx="9.2" cy="19.2" r="1.4" />
        <circle cx="17.2" cy="19.2" r="1.4" />
      </>
    ),
    packageIn: (
      <>
        <path d="M4 8h16v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V8Z" />
        <path d="M4 8 6.5 4h11L20 8" />
        <path d="M12 11v6m0 0-3-3m3 3 3-3" />
      </>
    ),
    arrowUp: (
      <>
        <path d="M12 16V4m0 0-4.5 4.5M12 4l4.5 4.5" />
        <path d="M4 17v1a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-1" />
      </>
    ),
    swap: (
      <>
        <path d="m7 4-4 4 4 4" />
        <path d="M3 8h14" />
        <path d="m17 20 4-4-4-4" />
        <path d="M21 16H7" />
      </>
    ),
    calendar: (
      <>
        <rect x="3" y="4.5" width="18" height="16.5" rx="2.5" />
        <path d="M8 2.5v4M16 2.5v4M3 9.5h18" />
      </>
    ),
    refresh: (
      <>
        <path d="M20 11a8 8 0 1 0 2 5.3" />
        <path d="M20 4v7h-7" />
      </>
    ),
    alert: (
      <>
        <path d="M10.29 3.86 1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0Z" />
        <path d="M12 9v4M12 17h.01" />
      </>
    ),
    checkCircle: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="m8.5 12.2 2.4 2.4 4.8-5.1" />
      </>
    ),
  };

  return <svg {...common}>{paths[name] || paths.swap}</svg>;
}

function StockComposition({ inventory }) {
  const total = Math.max(Number(inventory?.total_products || 0), 0);
  const low = Math.max(Number(inventory?.low_stock_count || 0), 0);
  const empty = Math.max(Number(inventory?.out_of_stock_count || 0), 0);
  const normal = Math.max(total - low - empty, 0);

  const denominator = Math.max(total, normal + low + empty, 0);

  const segments = [
    {
      key: "normal",
      label: "Stok normal",
      count: normal,
      ratio: denominator ? normal / denominator : 0,
      segClass: "wd-seg-normal",
      swatchClass: "wd-swatch-normal",
    },
    {
      key: "low",
      label: "Stok rendah",
      count: low,
      ratio: denominator ? low / denominator : 0,
      segClass: "wd-seg-low",
      swatchClass: "wd-swatch-low",
    },
    {
      key: "empty",
      label: "Stok habis",
      count: empty,
      ratio: denominator ? empty / denominator : 0,
      segClass: "wd-seg-empty",
      swatchClass: "wd-swatch-empty",
    },
  ];

  const colors = { normal: "var(--wd-green)", low: "var(--wd-coral)", empty: "url(#wd-stripes)" };
  let offset = 0;

  return (
    <div className="wd-stock-summary">
      <svg className="wd-donut" viewBox="0 0 120 120" role="img"
        aria-label={`Komposisi stok: ${normal} normal, ${low} rendah, ${empty} habis`}>
        <defs>
          <pattern id="wd-stripes" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
            <rect width="4" height="4" fill="#e9e9f0" />
            <rect width="1.6" height="4" fill="#a9a9bb" />
          </pattern>
        </defs>
        <circle cx="60" cy="60" r="46" fill="none" stroke="#eef0f4" strokeWidth="18" />
        {segments.map((seg) => {
          const length = seg.ratio * 100;
          const start = offset;
          offset += length;
          return length > 0 ? (
            <circle key={seg.key} cx="60" cy="60" r="46" fill="none" stroke={colors[seg.key]}
              strokeWidth="18" pathLength="100" strokeDasharray={`${length} ${100 - length}`}
              strokeDashoffset={-start} transform="rotate(-90 60 60)" />
          ) : null;
        })}
        <text x="60" y="65" textAnchor="middle" className="wd-donut-text">
          {formatPercent((denominator ? normal / denominator : 0) * 100)}
        </text>
      </svg>

      <div className="wd-donut-legend">
        {segments.map((item) => (
          <div key={item.key}>
            <span className="wd-legend-label">
              <span className={`wd-swatch ${item.swatchClass}`} aria-hidden="true" />
              {item.label}
            </span>
            <strong>{formatNumber(item.count)}</strong>
            <span className="wd-legend-pct">{formatPercent(item.ratio * 100)}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

const MOVEMENT_META = {
  PURCHASE: { label: "Pembelian", tagClass: "wd-tag-warn", tone: "blue", icon: "M4 5h2l2 10h10l2-7H7M10 19h.01M17 19h.01" },
  GOODS_RECEIPT: { label: "Penerimaan", tagClass: "wd-tag-ok", tone: "green", icon: "M12 3v11M7 10l5 5 5-5M4 16v4h16v-4" },
  SALE: { label: "Penjualan", tagClass: "wd-tag-warn", tone: "purple", icon: "M4 4h8l8 8-8 8-8-8zM8.5 8.5h.01" },
  STOCK_ISSUE: { label: "Barang keluar", tagClass: "", tone: "coral", icon: "M12 15V4M7 9l5-5 5 5M4 16v4h16v-4" },
  STOCK_OPNAME: { label: "Stock opname", tagClass: "", tone: "amber", icon: "M9 4h6v3H9zM9 5H6v15h12V5h-3M9 13l2 2 4-4" },
  ADJUSTMENT: { label: "Penyesuaian", tagClass: "", tone: "gray", icon: "M4 8h9M17 8h3M4 16h3M11 16h9M15 6v4M9 14v4" },
};

function getMovementMeta(type) {
  return (
    MOVEMENT_META[type] || {
      label: type || "Perubahan stok",
      tagClass: "",
    }
  );
}

function DashboardSkeleton() {
  return (
    <div className="wd-root" aria-busy="true" aria-label="Memuat ringkasan inventaris">
      <div className="wd-header">
        <div className="wd-header-copy" style={{ display: "flex", flexDirection: "column", gap: "8px" }}>
          <div className="wd-skel wd-skel-lg" style={{ width: "220px" }} />
          <div className="wd-skel wd-skel-sm" style={{ width: "320px", maxWidth: "100%" }} />
        </div>
        <div className="wd-header-actions">
          <div className="wd-skel" style={{ width: "176px", height: "40px" }} />
          <div className="wd-skel" style={{ width: "120px", height: "40px" }} />
        </div>
      </div>

      <div className="wd-kpi-strip">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="wd-kpi-cell">
            <div className="wd-skel wd-skel-sm" style={{ width: "55%" }} />
            <div className="wd-skel wd-skel-lg" style={{ width: "75%" }} />
            <div className="wd-skel wd-skel-sm" style={{ width: "62%" }} />
          </div>
        ))}
      </div>

      <div className="wd-grid-overview">
        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="wd-skel wd-skel-md" style={{ width: "148px" }} />
              <div className="wd-skel wd-skel-sm" style={{ width: "212px" }} />
            </div>
          </div>
          <div className="wd-sheet-body" style={{ display: "flex", flexDirection: "column", gap: "16px" }}>
            <div className="wd-skel wd-skel-lg" style={{ width: "96px" }} />
            <div className="wd-skel wd-skel-bar" />
            <div className="wd-skel wd-skel-row" />
            <div className="wd-skel wd-skel-row" />
          </div>
        </div>

        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="wd-skel wd-skel-md" style={{ width: "160px" }} />
              <div className="wd-skel wd-skel-sm" style={{ width: "200px" }} />
            </div>
          </div>
          <div className="wd-sheet-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {[1, 2, 3, 4].map((row) => (
              <div key={row} className="wd-skel wd-skel-row" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function DashboardPage() {
  const [dashboard, setDashboard] = useState(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [error, setError] = useState("");
  const [todayLabel, setTodayLabel] = useState("");

  useEffect(() => {
    setTodayLabel(
      new Intl.DateTimeFormat("id-ID", {
        weekday: "long",
        day: "numeric",
        month: "long",
        year: "numeric",
      }).format(new Date())
    );
  }, []);

  const loadDashboard = useCallback(async ({ isRefresh = false, signal } = {}) => {
    try {
      if (isRefresh) {
        setRefreshing(true);
      } else {
        setLoading(true);
      }
      setError("");

      const response = await fetch("/api/dashboard", {
        cache: "no-store",
        signal,
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.message || "Gagal mengambil data dashboard.");
      }

      setDashboard(result.data);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setError(err.message || "Terjadi kesalahan saat mengambil data.");
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadDashboard({ signal: controller.signal });
    return () => controller.abort();
  }, [loadDashboard]);

  function handleRefreshAll() {
    setRefreshKey((current) => current + 1);
    loadDashboard({ isRefresh: true });
  }

  const inventory = dashboard?.inventory || {};
  const activity = dashboard?.activity || {};
  const recentMovements = dashboard?.recent_movements || [];
  const lowStockProducts = dashboard?.low_stock_products || [];
  const totalCategories = dashboard?.total_categories;
  const totalSuppliers = dashboard?.total_suppliers;

  const lowCount = Number(inventory.low_stock_count || 0);
  const emptyCount = Number(inventory.out_of_stock_count || 0);
  const normalCount = Math.max(Number(inventory.total_products || 0) - lowCount - emptyCount, 0);

  const activityItems = [
    {
      label: "Pembelian",
      hint: "Transaksi pembelian tercatat",
      value: Number(activity.monthly_purchases || 0),
      icon: "cart",
      mutedBar: false,
      href: "/purchases",
    },
    {
      label: "Penerimaan barang",
      hint: "Barang masuk ke gudang",
      value: Number(activity.monthly_goods_receipts || 0),
      icon: "packageIn",
      mutedBar: false,
      href: "/goods-receipts",
    },
    {
      label: "Barang keluar",
      hint: "Pengeluaran unit barang",
      value: Number(activity.monthly_stock_issues || 0),
      icon: "arrowUp",
      mutedBar: true,
      href: "/stock-issues",
    },
    {
      label: "Pergerakan stok",
      hint: "Total mutasi stok bulan ini",
      value: Number(activity.monthly_stock_movements || 0),
      icon: "swap",
      mutedBar: true,
      href: null,
    },
  ];

  const maxActivity = Math.max(...activityItems.map((item) => item.value), 1);

  if (loading) {
    return <DashboardSkeleton />;
  }

  if (error) {
    return (
      <div className="wd-root">
        <div className="wd-error-panel" role="alert">
          <div className="wd-alert-icon">
            <Icon name="alert" size={24} />
          </div>
          <h1 className="wd-error-title">Dashboard tidak dapat dimuat</h1>
          <p className="wd-error-desc">{error}</p>
          <button
            type="button"
            onClick={() => loadDashboard()}
            className="wd-btn wd-btn-ink"
          >
            <Icon name="refresh" size={16} />
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  const productMetaParts = [];
  if (totalCategories !== undefined && totalCategories !== null) {
    productMetaParts.push(`${formatNumber(totalCategories)} kategori`);
  }
  if (totalSuppliers !== undefined && totalSuppliers !== null) {
    productMetaParts.push(`${formatNumber(totalSuppliers)} supplier`);
  }

  return (
    <div className="wd-root">
      {/* Header */}
      <header className="wd-header">
        <div className="wd-header-copy">
          <h1 className="wd-title">Selamat datang kembali 👋</h1>
          <p className="wd-subtitle">
            Kondisi stok, nilai persediaan, dan aktivitas transaksi Wardal.
          </p>
        </div>

        <div className="wd-header-actions">
          {todayLabel && (
            <div className="wd-date-stamp">
              <Icon name="calendar" size={15} />
              <span>{todayLabel}</span>
            </div>
          )}

          <button
            type="button"
            onClick={handleRefreshAll}
            disabled={refreshing}
            className="wd-btn"
          >
            <Icon
              name="refresh"
              size={15}
              className={refreshing ? "wd-spin" : ""}
            />
            <span>{refreshing ? "Memuat ulang" : "Muat ulang"}</span>
          </button>
        </div>
      </header>

      <section className="wd-kpi-cards" aria-label="Ringkasan persediaan">
        {[
          { label: "Total produk", value: inventory.total_products, note: `${formatNumber(inventory.total_stock_units)} unit stok` },
          { label: "Stok normal", value: normalCount, tone: "ok", note: productMetaParts.join(", ") || "Di atas batas minimum" },
          { label: "Stok rendah", value: lowCount, tone: "bad", note: "Perlu pembelian ulang" },
          { label: "Stok habis", value: emptyCount, tone: "bad", note: "Tidak tersedia" },
        ].map((card) => (
          <div key={card.label} className="wd-card">
            <div className="wd-card-top">
              <p>{card.label}</p>
              {card.tone && (
                <span className={`wd-badge wd-badge-${card.tone}`} title="Persentase dari total produk">
                  {formatPercent((Number(card.value) / Math.max(Number(inventory.total_products || 0), 1)) * 100)}
                </span>
              )}
            </div>
            <p className="wd-card-value">{formatNumber(card.value)}</p>
            <p className="wd-kpi-note">{card.note}</p>
          </div>
        ))}
      </section>

      <AnalyticsOverview
        refreshKey={refreshKey}
        aside={
          <div className="wd-sheet">
            <div className="wd-sheet-head">
              <h2 className="wd-sheet-title">Peringatan stok</h2>
            </div>
            <div className="wd-sheet-body">
              <StockComposition inventory={inventory} />
              <p className="wd-stock-value">
                Nilai persediaan <strong>{formatCurrency(inventory.inventory_cost_value)}</strong>
              </p>
            </div>
          </div>
        }
      >
        {/* Low Stock Products */}
        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div>
              <h2 className="wd-sheet-title">Produk stok rendah</h2>
              <p className="wd-sheet-subtitle">
                Produk pada atau di bawah batas stok minimum
              </p>
            </div>
            <Link href="/products" className="wd-text-link">
              Lihat produk
            </Link>
          </div>

          {lowStockProducts.length === 0 ? (
            <div className="wd-empty">
              <Icon name="checkCircle" size={22} className="wd-empty-icon" />
              <p className="wd-empty-title">Semua stok produk aman</p>
              <p className="wd-empty-desc">
                Tidak ada produk yang berada di bawah batas minimum.
              </p>
            </div>
          ) : (
            <div className="wd-table-wrap">
              <table className="wd-table">
                <thead>
                  <tr>
                    <th>Produk</th>
                    <th className="wd-num">Stok</th>
                    <th className="wd-num">Minimum</th>
                    <th className="wd-num">Status</th>
                    <th className="wd-num">Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {lowStockProducts.map((product) => {
                    const qty = Number(product.stock_quantity || 0);
                    const min = Number(product.minimum_stock || 0);
                    const isEmpty = qty <= 0;

                    return (
                      <tr key={product.id}>
                        <td>
                          <p className="wd-prod-name">{product.name}</p>
                          <p className="wd-prod-sku">{product.sku || "-"}</p>
                        </td>
                        <td className="wd-num">
                          <span>{formatNumber(qty)}</span>{" "}
                          <span className="wd-stock-unit">{product.unit}</span>
                        </td>
                        <td className="wd-num">{formatNumber(min)}</td>
                        <td className="wd-num">
                          <span
                            className={`wd-tag ${
                              isEmpty ? "wd-tag-danger" : "wd-tag-warn"
                            }`}
                          >
                            {isEmpty ? "Habis" : "Rendah"}
                          </span>
                        </td>
                        <td className="wd-num">
                          <Link href="/products" className="wd-text-link">Kelola</Link>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>

      </AnalyticsOverview>

      {/* Operational Ledger Tables */}
      <section className="wd-grid-tables">
        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div>
              <h2 className="wd-sheet-title">Aktivitas bulan ini</h2>
              <p className="wd-sheet-subtitle">
                Ringkasan transaksi dan mutasi inventaris
              </p>
            </div>
          </div>

          <div className="wd-list">
            {activityItems.map((item) => {
              const scale =
                item.value > 0 ? Math.max(item.value / maxActivity, 0.04) : 0;

              const content = (
                <>
                  <div className="wd-activity-top">
                    <div className="wd-activity-meta">
                      <Icon
                        name={item.icon}
                        size={16}
                        className="wd-activity-icon"
                      />
                      <div>
                        <p className="wd-activity-label">{item.label}</p>
                        <p className="wd-activity-hint">{item.hint}</p>
                      </div>
                    </div>
                    <span className="wd-activity-value">
                      {formatNumber(item.value)}
                    </span>
                  </div>
                  <div className="wd-bar-track" aria-hidden="true">
                    <div
                      className={`wd-bar-fill ${item.mutedBar ? "wd-bar-fill-muted" : ""}`}
                      style={{ transform: `scaleX(${scale})` }}
                    />
                  </div>
                </>
              );

              if (item.href) {
                return (
                  <Link
                    key={item.label}
                    href={item.href}
                    className="wd-activity-row"
                  >
                    {content}
                  </Link>
                );
              }

              return (
                <div key={item.label} className="wd-activity-row">
                  {content}
                </div>
              );
            })}
          </div>
        </div>
        {/* Recent Movements */}
        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div>
              <h2 className="wd-sheet-title">Pergerakan stok terbaru</h2>
              <p className="wd-sheet-subtitle">
                Lima perubahan stok terakhir yang tercatat
              </p>
            </div>
          </div>

          {recentMovements.length === 0 ? (
            <div className="wd-empty">
              <Icon name="swap" size={22} className="wd-empty-icon" />
              <p className="wd-empty-title">Belum ada pergerakan stok</p>
              <p className="wd-empty-desc">
                Aktivitas perubahan stok akan tampil otomatis di sini.
              </p>
            </div>
          ) : (
            <div className="wd-list">
              {recentMovements.map((movement) => {
                const change = Number(movement.quantity_change || 0);
                const isPositive = change >= 0;
                const meta = getMovementMeta(movement.movement_type);

                return (
                  <div key={movement.id} className="wd-move-row">
                    <span className={`wd-move-icon wd-move-icon-${meta.tone || "gray"}`} aria-hidden="true">
                      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                        <path d={meta.icon || "M4 8h14l-4-4M20 16H6l4 4"} />
                      </svg>
                    </span>
                    <div className="wd-move-main">
                      <p className="wd-move-title">{movement.product_name}</p>
                      <div className="wd-move-meta">
                        <span
                          className={`wd-tag ${meta.tagClass}`.trim()}
                        >
                          {meta.label}
                        </span>
                        <span>{movement.created_by_name || "Sistem"}</span>
                        <span className="wd-fig">{formatDate(movement.created_at)}</span>
                      </div>
                    </div>

                    <span
                      className={`wd-move-delta ${
                        isPositive ? "wd-move-delta-in" : "wd-move-delta-out"
                      }`}
                    >
                      {change > 0 ? "+" : ""}
                      {formatNumber(change)}
                    </span>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
