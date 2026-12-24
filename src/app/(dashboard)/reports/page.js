
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

// FORMAT DATA

function formatCurrency(value) {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(
    Number(value || 0)
  );
}

function formatDate(value) {
  if (!value) return "-";

  return new Intl.DateTimeFormat("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(value));
}

function getLocalDate(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function getInitialPeriod() {
  const today = getLocalDate();

  return {
    start: `${today.slice(0, 7)}-01`,
    end: today,
  };
}

function escapeCsv(value) {
  let text = String(value ?? "");

  // Mempertahankan angka agar tidak dianggap sebagai teks formula
  const isNumber = typeof value === "number" ||
    (typeof value === "string" &&
      /^-?\d+(\.\d+)?$/.test(value.trim()));

  // Mencegah CSV Formula Injection pada data teks
  if (!isNumber && /^[\s]*[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  // Mengamankan tanda kutip dan format CSV
  return `"${text.replace(/"/g, '""')}"`;
}


// KOMPONEN UTAMA

export default function ReportsPage() {
  const initialPeriod = useMemo(
    () => getInitialPeriod(),
    []
  );

  const [startDate, setStartDate] = useState(
    initialPeriod.start
  );

  const [endDate, setEndDate] = useState(
    initialPeriod.end
  );

  const [appliedPeriod, setAppliedPeriod] =
    useState(initialPeriod);


  const [report, setReport] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

 
  // MENGAMBIL DATA DARI API

  const loadReport = useCallback(async (period) => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        start_date: period.start,
        end_date: period.end,
      });

      const response = await fetch(
        `/api/reports?${params.toString()}`,
        {
          credentials: "same-origin",
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal memuat laporan."
        );
      }

      setReport(result.data);
    } catch (err) {
      setError(
        err.message || "Terjadi kesalahan saat memuat laporan."
      );
      setReport(null);
    } finally {
      setLoading(false);
    }
  }, []);

  // Memuat ulang data ketika periode berubah.
  useEffect(() => {
    loadReport(appliedPeriod);
  }, [appliedPeriod, loadReport]);


  // FILTER PERIODE CEPAT

  function applyPreset(preset) {
    const now = new Date();
    const today = getLocalDate(now);

    let start = today;

    if (preset === "last30") {
      const date = new Date(now);
      date.setDate(date.getDate() - 29);
      start = getLocalDate(date);
    }

    if (preset === "month") {
      start = `${today.slice(0, 7)}-01`;
    }

    if (preset === "year") {
      start = `${now.getFullYear()}-01-01`;
    }

    setStartDate(start);
    setEndDate(today);

    setAppliedPeriod({
      start,
      end: today,
    });
  }

  //function print

  function printReport() {
    window.print();
  }

  // FILTER TANGGAL MANUAL

  function handleFilterSubmit(event) {
    event.preventDefault();

    if (startDate > endDate) {
      setError(
        "Tanggal mulai tidak boleh melewati tanggal akhir."
      );
      return;
    }

    setAppliedPeriod({
      start: startDate,
      end: endDate,
    });
  }


  // =====EKSPOR CSV=====

  function exportCsv() {
    if (!report) return;

    const rows = [
      [
        "Laporan Wardal",
        `${report.period.start_date} sampai ${report.period.end_date}`,
      ],
      [],
      ["Ringkasan", "Nilai"],
      ["Jumlah penjualan", report.summary.sales_count],
      ["Penjualan bersih", report.summary.net_sales],
      ["HPP", report.summary.cost_of_goods],
      ["Laba kotor", report.summary.gross_profit],
      ["Jumlah pembelian", report.summary.purchases_count],
      ["Nilai pembelian", report.summary.purchases_total],
      [],
      [
        "Produk terlaris",
        "SKU",
        "Jumlah terjual",
        "Nilai penjualan",
        "HPP",
        "Laba kotor",
      ],
      [],
      ["Performa Kategori"],
      ["Kategori", "Unit Terjual", "Penjualan", "HPP", "Laba Kotor"],
      ...report.categories.map((item) => [
        item.category_name,
        item.quantity_sold,
        item.sales_value,
        item.cost_value,
        item.gross_profit,
      ]),
      [],
      ["Performa Supplier"],
      ["Supplier", "Jumlah Transaksi", "Unit Dipesan", "Total Pembelian"],
      ...report.supplier_performance.map((item) => [
        item.supplier_name,
        item.purchases_count,
        item.items_ordered,
        item.purchases_value,
      ]),
      [],
      ["Kondisi Persediaan"],
      ["Total Produk", "Total Unit", "Nilai Persediaan", "Stok Menipis", "Stok Habis"],
      [
        report.stock_summary.total_products,
        report.stock_summary.total_stock_units,
        report.stock_summary.inventory_value,
        report.stock_summary.low_stock_count,
        report.stock_summary.out_of_stock_count,
      ],
      ...report.top_products.map((item) => [
        item.product_name,
        item.sku,
        item.quantity_sold,
        item.sales_value,
        item.cost_value,
        item.gross_profit,
      ]),
      [],
      [
        "Tanggal",
        "Jenis",
        "Nomor transaksi",
        "Pelanggan/Supplier",
        "Status",
        "Total",
      ],
      ...report.recent_transactions.map((item) => [
        item.transaction_date,
        item.transaction_type === "SALE"
          ? "Penjualan"
          : "Pembelian",
        item.reference_number,
        item.counterparty || "-",
        item.status,
        item.total,
      ]),
    ];

    const csv =
      "\uFEFF" +
      rows
        .map((row) =>
          row.map(escapeCsv).join(",")
        )
        .join("\r\n");

    const blob = new Blob([csv], {
      type: "text/csv;charset=utf-8;",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download =
      `laporan-wardal-${report.period.start_date}-${report.period.end_date}.csv`;

    document.body.appendChild(link);
    link.click();
    link.remove();

    URL.revokeObjectURL(url);
  }

  
  // DATA UNTUK TAMPILAN

  const summary = report?.summary;

  const maxMonthlyValue = Math.max(
    1,
    ...(report?.monthly || []).flatMap((item) => [
      Number(item.sales || 0),
      Number(item.purchases || 0),
    ])
  );

  const cards = [
    {
      label: "Penjualan Bersih",
      value: formatCurrency(summary?.net_sales),
      note: `${formatNumber(summary?.sales_count)} transaksi penjualan`,
    },
    {
      label: "Total Pembelian",
      value: formatCurrency(summary?.purchases_total),
      note: `${formatNumber(summary?.purchases_count)} transaksi pembelian`,
    },
    {
      label: "Harga Pokok Penjualan",
      value: formatCurrency(summary?.cost_of_goods),
      note: "Berdasarkan snapshot harga beli",
    },
    {
      label: "Laba Kotor",
      value: formatCurrency(summary?.gross_profit),
      note: "Penjualan bersih dikurangi HPP",
    },
  ];


  // RENDER HALAMAN

  return (
    <div className="space-y-6 pb-8">

      {/* HEADER */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <p className="text-sm font-medium text-blue-600">
            Analisis usaha
          </p>

          <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">
            Laporan
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Ringkasan penjualan, pembelian, dan laba kotor berdasarkan periode.
          </p>
        </div>
        <div className="flex flex-wrap gap-x-2">
          <button
          type="button"
          onClick={exportCsv}
          disabled={!report || loading}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <span className="mr-2">↓</span>
          Ekspor CSV
        </button>

        <button
          type="button"
          onClick={printReport}
          disabled={!report || loading}
          className="inline-flex items-center justify-center rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          <span className="mr-2">↓</span>
          Cetak / Simpan PDF
        </button>
        </div>
        
      </div>

      {/* FILTER PERIODE */}
      <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:p-5">

        <div className="mb-4 flex flex-wrap gap-2">
          {[
            { label: "Hari ini", value: "today" },
            { label: "30 hari terakhir", value: "last30" },
            { label: "Bulan ini", value: "month" },
            { label: "Tahun ini", value: "year" },
          ].map((preset) => (
            <button
              key={preset.value}
              type="button"
              onClick={() => applyPreset(preset.value)}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold text-slate-600 transition hover:bg-slate-50 cursor-pointer"
            >
              {preset.label}
            </button>
          ))}
        </div>

        <form
          onSubmit={handleFilterSubmit}
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <label className="flex-1 text-sm font-medium text-slate-700">
            Dari tanggal

            <input
              type="date"
              value={startDate}
              onChange={(event) =>
                setStartDate(event.target.value)
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none cursor-pointer focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              required
            />
          </label>

          <label className="flex-1 text-sm font-medium text-slate-700">
            Sampai tanggal

            <input
              type="date"
              value={endDate}
              min={startDate}
              onChange={(event) =>
                setEndDate(event.target.value)
              }
              className="mt-1.5 w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm cursor-pointer outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              required
            />
          </label>

          <button
            type="submit"
            disabled={loading}
            className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 disabled:opacity-60 cursor-pointer"
          >
            Terapkan Filter
          </button>
        </form>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700"
          >
            {error}
          </p>
        )}
      </section>

      {/* LOADING */}
      {loading ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500">
          Memuat laporan...
        </div>
      ) : report ? (
        <>

          {/* Ringkasan Persediaan */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-5">
            {[
              {
                label: "Total Produk",
                value: formatNumber(report.stock_summary.total_products),
              },
              {
                label: "Total Unit Stok",
                value: formatNumber(report.stock_summary.total_stock_units),
              },
              {
                label: "Nilai Persediaan",
                value: formatCurrency(report.stock_summary.inventory_value),
              },
              {
                label: "Stok Menipis",
                value: formatNumber(report.stock_summary.low_stock_count),
              },
              {
                label: "Stok Habis",
                value: formatNumber(report.stock_summary.out_of_stock_count),
              },
            ].map((item) => (
              <div
                key={item.label}
                className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm"
              >
                <p className="text-xs font-medium text-slate-500">{item.label}</p>
                <p className="mt-2 break-words text-xl font-bold text-slate-900">
                  {item.value}
                </p>
              </div>
            ))}
          </section>

          {/* RINGKASAN KEUANGAN */}
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {cards.map((card) => (
              <div
                key={card.label}
                className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <p className="text-sm font-medium text-slate-500">
                  {card.label}
                </p>

                <p className="mt-3 break-words text-xl font-bold tracking-tight text-slate-900">
                  {card.value}
                </p>

                <p className="mt-2 text-xs text-slate-500">
                  {card.note}
                </p>
              </div>
            ))}
          </section>

          {/* GRAFIK BULANAN */}
          <section className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">

            <div className="mb-5 flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="font-bold text-slate-900">
                  Tren Penjualan dan Pembelian
                </h2>

                <p className="mt-1 text-xs text-slate-500">
                  Perbandingan nilai penjualan bersih dan total pembelian.
                </p>
              </div>

              <div className="flex gap-4 text-xs font-medium text-slate-600">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-blue-600" />
                  Penjualan
                </span>

                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-sm bg-amber-400" />
                  Pembelian
                </span>
              </div>
            </div>

            {report.monthly.length === 0 ? (
              <p className="py-8 text-center text-sm text-slate-500">
                Belum ada transaksi pada periode ini.
              </p>
            ) : (
              <div className="space-y-4">
                {report.monthly.map((item) => (
                  <div
                    key={item.month}
                    className="grid grid-cols-[76px_minmax(0,1fr)] items-center gap-3"
                  >
                    <p className="text-xs font-medium text-slate-500">
                      {new Intl.DateTimeFormat("id-ID", {
                        month: "short",
                        year: "2-digit",
                        timeZone: "UTC",
                      }).format(
                        new Date(`${item.month}-01T00:00:00Z`)
                      )}
                    </p>

                    <div className="space-y-1.5">
                      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-blue-600"
                          style={{
                            width: `${
                              (Number(item.sales) / maxMonthlyValue) * 100
                            }%`,
                          }}
                        />
                      </div>

                      <div className="h-3 overflow-hidden rounded-full bg-slate-100">
                        <div
                          className="h-full rounded-full bg-amber-400"
                          style={{
                            width: `${
                              (Number(item.purchases) / maxMonthlyValue) * 100
                            }%`,
                          }}
                        />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Performa Kategori */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">Performa Kategori</h2>
              <p className="mt-1 text-xs text-slate-500">
                Perbandingan penjualan berdasarkan kategori produk.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[650px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Kategori</th>
                    <th className="px-5 py-3 text-right">Unit Terjual</th>
                    <th className="px-5 py-3 text-right">Penjualan</th>
                    <th className="px-5 py-3 text-right">HPP</th>
                    <th className="px-5 py-3 text-right">Laba Kotor</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {report.categories.length > 0 ? (
                    report.categories.map((item) => (
                      <tr key={item.category_id} className="text-slate-700">
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {item.category_name}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {formatNumber(item.quantity_sold)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {formatCurrency(item.sales_value)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {formatCurrency(item.cost_value)}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold">
                          {formatCurrency(item.gross_profit)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="5" className="px-5 py-8 text-center text-slate-500">
                        Belum ada penjualan berdasarkan kategori.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* Performa Supplier */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">
            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">Performa Supplier</h2>
              <p className="mt-1 text-xs text-slate-500">
                Ringkasan pembelian berdasarkan supplier.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[600px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Supplier</th>
                    <th className="px-5 py-3 text-right">Transaksi</th>
                    <th className="px-5 py-3 text-right">Unit Dipesan</th>
                    <th className="px-5 py-3 text-right">Total Pembelian</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {report.supplier_performance.length > 0 ? (
                    report.supplier_performance.map((item) => (
                      <tr key={item.supplier_id} className="text-slate-700">
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {item.supplier_name}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {formatNumber(item.purchases_count)}
                        </td>
                        <td className="px-5 py-3 text-right">
                          {formatNumber(item.items_ordered)}
                        </td>
                        <td className="px-5 py-3 text-right font-semibold">
                          {formatCurrency(item.purchases_value)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan="4" className="px-5 py-8 text-center text-slate-500">
                        Belum ada transaksi pembelian dari supplier.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* PRODUK TERLARIS */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">

            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">
                Produk Terlaris
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Diurutkan berdasarkan jumlah unit yang terjual.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Produk</th>
                    <th className="px-5 py-3">SKU</th>
                    <th className="px-5 py-3 text-right">Terjual</th>
                    <th className="px-5 py-3 text-right">Penjualan</th>
                    <th className="px-5 py-3 text-right">Laba Kotor</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {report.top_products.length ? (
                    report.top_products.map((item) => (
                      <tr
                        key={item.product_id}
                        className="text-slate-700"
                      >
                        <td className="px-5 py-3 font-medium text-slate-900">
                          {item.product_name}
                        </td>

                        <td className="px-5 py-3 text-slate-500">
                          {item.sku}
                        </td>

                        <td className="px-5 py-3 text-right tabular-nums">
                          {formatNumber(item.quantity_sold)}
                        </td>

                        <td className="px-5 py-3 text-right tabular-nums">
                          {formatCurrency(item.sales_value)}
                        </td>

                        <td className="px-5 py-3 text-right font-semibold tabular-nums">
                          {formatCurrency(item.gross_profit)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan="5"
                        className="px-5 py-8 text-center text-slate-500"
                      >
                        Belum ada data produk terjual.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

          {/* TRANSAKSI TERBARU */}
          <section className="rounded-2xl border border-slate-200 bg-white shadow-sm">

            <div className="border-b border-slate-100 px-5 py-4">
              <h2 className="font-bold text-slate-900">
                Transaksi Terbaru
              </h2>

              <p className="mt-1 text-xs text-slate-500">
                Maksimal 20 transaksi penjualan dan pembelian terakhir.
              </p>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-5 py-3">Tanggal</th>
                    <th className="px-5 py-3">Jenis</th>
                    <th className="px-5 py-3">Nomor</th>
                    <th className="px-5 py-3">Pelanggan / Supplier</th>
                    <th className="px-5 py-3">Total</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-slate-100">
                  {report.recent_transactions.length ? (
                    report.recent_transactions.map((item) => (
                      <tr
                        key={`${item.transaction_type}-${item.id}`}
                        className="text-slate-700"
                      >
                        <td className="whitespace-nowrap px-5 py-3">
                          {formatDate(item.transaction_date)}
                        </td>

                        <td className="px-5 py-3">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-semibold ${
                              item.transaction_type === "SALE"
                                ? "bg-blue-50 text-blue-700"
                                : "bg-amber-50 text-amber-700"
                            }`}
                          >
                            {item.transaction_type === "SALE"
                              ? "Penjualan"
                              : "Pembelian"}
                          </span>
                        </td>

                        <td className="px-5 py-3 font-medium text-slate-900">
                          {item.reference_number}
                        </td>

                        <td className="px-5 py-3">
                          {item.counterparty || "-"}
                        </td>

                        <td className="whitespace-nowrap px-5 py-3 font-semibold">
                          {formatCurrency(item.total)}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td
                        colSpan="5"
                        className="px-5 py-8 text-center text-slate-500"
                      >
                        Belum ada transaksi pada periode ini.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>

        </>
      ) : null}
    </div>
  );
}
