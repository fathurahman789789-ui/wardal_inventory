"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import "./dashboard.css";

const formatCurrency = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));

const formatNumber = (value) =>
  new Intl.NumberFormat("id-ID").format(Number(value || 0));

function formatCompactIdr(value) {
  const num = Number(value || 0);
  if (num <= 0) return "0";
  if (num >= 1_000_000_000) {
    return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(num / 1_000_000_000)} M`;
  }
  if (num >= 1_000_000) {
    return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 1 }).format(num / 1_000_000)} jt`;
  }
  if (num >= 1_000) {
    return `${new Intl.NumberFormat("id-ID", { maximumFractionDigits: 0 }).format(num / 1_000)} rb`;
  }
  return formatNumber(num);
}

function getNiceMax(rawMax) {
  if (!Number.isFinite(rawMax) || rawMax <= 0) return 0;
  const magnitude = Math.pow(10, Math.floor(Math.log10(rawMax)));
  const normalized = rawMax / magnitude;
  if (normalized <= 1) return 1 * magnitude;
  if (normalized <= 2) return 2 * magnitude;
  if (normalized <= 5) return 5 * magnitude;
  return 10 * magnitude;
}

function AnalyticsSkeleton() {
  return (
    <div className="wd-section" aria-busy="true" aria-label="Memuat analytics">
      <div className="wd-kpi-strip">
        {[1, 2, 3, 4].map((item) => (
          <div key={item} className="wd-kpi-cell">
            <div className="wd-skel wd-skel-sm" style={{ width: "60%" }} />
            <div className="wd-skel wd-skel-lg" style={{ width: "78%" }} />
            <div className="wd-skel wd-skel-sm" style={{ width: "48%" }} />
          </div>
        ))}
      </div>

      <div className="wd-grid-analytics">
        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="wd-skel wd-skel-md" style={{ width: "40%" }} />
              <div className="wd-skel wd-skel-sm" style={{ width: "32%" }} />
            </div>
          </div>
          <div className="wd-sheet-body">
            <div className="wd-skel wd-skel-chart" />
          </div>
        </div>

        <div className="wd-sheet">
          <div className="wd-sheet-head">
            <div style={{ flex: 1, display: "flex", flexDirection: "column", gap: "8px" }}>
              <div className="wd-skel wd-skel-md" style={{ width: "45%" }} />
              <div className="wd-skel wd-skel-sm" style={{ width: "58%" }} />
            </div>
          </div>
          <div className="wd-sheet-body" style={{ display: "flex", flexDirection: "column", gap: "12px" }}>
            {[1, 2, 3, 4].map((item) => (
              <div key={item} className="wd-skel wd-skel-row" />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default function AnalyticsOverview({ refreshKey = 0, aside = null, children }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [activeMonthKey, setActiveMonthKey] = useState(null);

  const loadAnalytics = useCallback(async (signal) => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("/api/dashboard/analytics", {
        credentials: "same-origin",
        signal,
        cache: "no-store",
      });
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Analytics gagal dimuat.");
      }

      setData(result.data);
    } catch (err) {
      if (err?.name !== "AbortError") {
        setError(err.message || "Terjadi kesalahan saat memuat analytics.");
      }
    } finally {
      if (!signal?.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    loadAnalytics(controller.signal);
    return () => controller.abort();
  }, [loadAnalytics, refreshKey]);

  const summary = data?.summary || {};
  const monthly = data?.monthly || [];
  const topProducts = data?.top_products || [];

  const { niceMax, hasAnyValue } = useMemo(() => {
    let rawMax = 0;
    for (const row of monthly) {
      const s = Number(row.sales_value || 0);
      const p = Number(row.purchase_value || 0);
      if (s + p > rawMax) rawMax = s + p;
    }
    return {
      niceMax: getNiceMax(rawMax),
      hasAnyValue: rawMax > 0,
    };
  }, [monthly]);

  const activeMonth = useMemo(() => {
    if (monthly.length === 0) return null;
    if (activeMonthKey) {
      const found = monthly.find((m) => m.month === activeMonthKey);
      if (found) return found;
    }
    return monthly[monthly.length - 1];
  }, [monthly, activeMonthKey]);

  const activeIndex = monthly.findIndex((m) => m.month === activeMonth?.month);

  const topMaxQty = useMemo(() => {
    return Math.max(...topProducts.map((p) => Number(p.quantity_sold || 0)), 1);
  }, [topProducts]);

  const grossProfit = Number(summary.gross_profit || 0);
  const yTicks = niceMax > 0 ? [niceMax, niceMax / 2, 0] : [0];

  return (
    <section className="wd-section" aria-label="Analytics">
      <div className="wd-grid-overview">
        {loading ? (
          <div className="wd-sheet wd-sheet-body" aria-busy="true"><div className="wd-skel wd-skel-chart" /></div>
        ) : error ? (
          <div className="wd-error-inline" role="alert">
            <span>{error}</span>
            <button type="button" className="wd-btn" onClick={() => loadAnalytics()}>
              Muat ulang analytics
            </button>
          </div>
        ) : (
            <div className="wd-sheet">
              <div className="wd-sheet-head">
                <div>
                  <h3 className="wd-sheet-title">Arus kas</h3>
                  <p className="wd-sheet-subtitle">
                    Penjualan dan pembelian, 12 bulan terakhir
                  </p>
                </div>

                <div className="wd-chart-legend" aria-label="Legenda grafik">
                  <span className="wd-chart-legend-item">
                    <span className="wd-swatch wd-swatch-sales" aria-hidden="true" />
                    Penjualan
                  </span>
                  <span className="wd-chart-legend-item">
                    <span className="wd-swatch wd-swatch-purchase" aria-hidden="true" />
                    Pembelian
                  </span>
                </div>
              </div>

              <div className="wd-sheet-body">
                {monthly.length === 0 || !hasAnyValue ? (
                  <div className="wd-empty">
                    <p className="wd-empty-title">Belum ada data transaksi</p>
                    <p className="wd-empty-desc">
                      Grafik perbandingan penjualan dan pembelian tampil setelah transaksi tercatat.
                    </p>
                  </div>
                ) : (
                  <>
                    <div className="wd-chart-shell">
                      <div className="wd-chart-yaxis" aria-hidden="true">
                        {yTicks.map((tick) => (
                          <span key={tick}>{formatCompactIdr(tick)}</span>
                        ))}
                      </div>

                      <div className="wd-chart-plot">
                        <div className="wd-chart-grid">
                          <span className="wd-chart-gridline" style={{ top: "0%" }} aria-hidden="true" />
                          <span className="wd-chart-gridline" style={{ top: "50%" }} aria-hidden="true" />

                          {monthly.map((month) => {
                            const salesVal = Number(month.sales_value || 0);
                            const purchaseVal = Number(month.purchase_value || 0);
                            const total = salesVal + purchaseVal;
                            const height = total > 0 ? Math.max((total / niceMax) * 100, 3) : 0;

                            return (
                              <button
                                key={month.month}
                                type="button"
                                className="wd-chart-col"
                                data-active={activeMonth?.month === month.month}
                                aria-label={`${month.month_label}: penjualan ${formatCurrency(salesVal)}, pembelian ${formatCurrency(purchaseVal)}`}
                                onMouseEnter={() => setActiveMonthKey(month.month)}
                                onFocus={() => setActiveMonthKey(month.month)}
                                onClick={() => setActiveMonthKey(month.month)}
                              >
                                <span className="wd-stack" style={{ height: `${height}%` }}>
                                  <span className="wd-stack-purchase" style={{ flexGrow: purchaseVal }} />
                                  <span className="wd-stack-sales" style={{ flexGrow: salesVal }} />
                                </span>
                              </button>
                            );
                          })}

                          {activeMonth && (
                            <div
                              className="wd-tooltip"
                              aria-live="polite"
                              style={activeIndex < monthly.length / 2
                                ? { left: `${((activeIndex + 1) / monthly.length) * 100}%` }
                                : { right: `${((monthly.length - activeIndex) / monthly.length) * 100}%` }}
                            >
                              <span><i className="wd-swatch wd-swatch-sales" />Penjualan <b>{formatCurrency(activeMonth.sales_value)}</b></span>
                              <span><i className="wd-swatch wd-swatch-purchase" />Pembelian <b>{formatCurrency(activeMonth.purchase_value)}</b></span>
                            </div>
                          )}
                        </div>

                        <div className="wd-chart-xlabels" aria-hidden="true">
                          {monthly.map((month) => (
                            <span
                              key={month.month}
                              className={`wd-chart-xlabel ${
                                activeMonth?.month === month.month ? "wd-chart-xlabel-active" : ""
                              }`}
                            >
                              {month.month_label}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>

                  </>
                )}
              </div>
            </div>
        )}
        {aside}
      </div>

      {children}

      {!loading && !error && (
        <>
          <div className="wd-kpi-strip">
            <div className="wd-kpi-cell">
              <p className="wd-kpi-label">Penjualan bersih</p>
              <p className="wd-kpi-value" title={formatCurrency(summary.net_sales)}>
                {formatCurrency(summary.net_sales)}
              </p>
              <p className="wd-kpi-note">
                {formatNumber(summary.total_sales)} transaksi selesai
              </p>
            </div>

            <div className="wd-kpi-cell">
              <p className="wd-kpi-label">Pembelian terkonfirmasi</p>
              <p className="wd-kpi-value" title={formatCurrency(summary.purchase_value)}>
                {formatCurrency(summary.purchase_value)}
              </p>
              <p className="wd-kpi-note">
                {formatNumber(summary.total_purchases)} transaksi pembelian
              </p>
            </div>

            <div className="wd-kpi-cell">
              <p className="wd-kpi-label">HPP barang terjual</p>
              <p className="wd-kpi-value" title={formatCurrency(summary.cost_of_goods)}>
                {formatCurrency(summary.cost_of_goods)}
              </p>
              <p className="wd-kpi-note">Berdasarkan harga beli transaksi</p>
            </div>

            <div className="wd-kpi-cell">
              <p className="wd-kpi-label">Laba kotor</p>
              <p className="wd-kpi-value" title={formatCurrency(grossProfit)}>
                {formatCurrency(grossProfit)}
              </p>
              <p className="wd-kpi-note">
                {grossProfit < 0
                  ? "Defisit terhadap HPP bulan ini"
                  : "Penjualan bersih dikurangi HPP"}
              </p>
            </div>
          </div>

            <div className="wd-sheet">
              <div className="wd-sheet-head">
                <div>
                  <h3 className="wd-sheet-title">Produk terlaris</h3>
                  <p className="wd-sheet-subtitle">
                    Lima produk berdasarkan unit terjual 12 bulan terakhir
                  </p>
                </div>
              </div>

              {topProducts.length === 0 ? (
                <div className="wd-empty">
                  <p className="wd-empty-title">Belum ada penjualan selesai</p>
                  <p className="wd-empty-desc">
                    Peringkat produk akan muncul setelah transaksi penjualan selesai.
                  </p>
                </div>
              ) : (
                <div className="wd-list">
                  {topProducts.map((product, index) => {
                    const qty = Number(product.quantity_sold || 0);
                    const scale = qty > 0 ? Math.max(qty / topMaxQty, 0.04) : 0;

                    return (
                      <div key={product.product_id} className="wd-rank-row">
                        <div className="wd-rank-top">
                          <div className="wd-rank-info">
                            <span className="wd-rank-index">{index + 1}</span>
                            <p className="wd-rank-name" title={product.product_name}>
                              {product.product_name}
                            </p>
                          </div>
                          <span className="wd-rank-qty">
                            {formatNumber(qty)} unit
                          </span>
                        </div>

                        <div className="wd-rank-sub">
                          <span className="wd-fig">{product.sku || "Tanpa SKU"}</span>
                          <span className="wd-fig">{formatCurrency(product.gross_value)}</span>
                        </div>

                        <div className="wd-rank-bar-track" aria-hidden="true">
                          <div
                            className="wd-rank-bar-fill"
                            style={{ transform: `scaleX(${scale})` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
        </>
      )}
    </section>
  );
}
