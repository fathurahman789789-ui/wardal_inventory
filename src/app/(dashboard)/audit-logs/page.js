"use client";

import { useCallback, useEffect, useState } from "react";

const TABLE_OPTIONS = [
  "categories",
  "suppliers",
  "products",
  "users",
  "purchases",
  "goods_receipts",
  "sales",
  "stock_issues",
  "stock_opnames",
];

const ACTION_OPTIONS = [
  "CREATE",
  "UPDATE",
  "DELETE",
  "ACTIVATE",
  "DEACTIVATE",
  "COMPLETE",
  "CANCEL",
];

function formatDate(value) {
  if (!value) return "-";

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function formatJson(value) {
  if (value === null || value === undefined) return null;

  if (typeof value === "string") {
    try {
      return JSON.parse(value);
    } catch {
      return value;
    }
  }

  return value;
}

function ActionBadge({ action }) {
  const styles = {
    CREATE: "bg-blue-50 text-blue-700",
    UPDATE: "bg-amber-50 text-amber-700",
    DELETE: "bg-red-50 text-red-700",
    DEACTIVATE: "bg-red-50 text-red-700",
    ACTIVATE: "bg-green-50 text-green-700",
    COMPLETE: "bg-green-50 text-green-700",
    CANCEL: "bg-gray-100 text-gray-700",
  };

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
        styles[action] || "bg-gray-100 text-gray-700"
      }`}
    >
      {action || "-"}
    </span>
  );
}

function JsonPanel({ title, value, emptyText }) {
  const data = formatJson(value);

  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-gray-200 bg-white">
      <div className="border-b border-gray-200 px-4 py-3">
        <h3 className="text-sm font-semibold text-gray-800">
          {title}
        </h3>
      </div>

      <div className="max-h-80 overflow-auto p-4">
        {data === null ? (
          <p className="text-sm text-gray-400">{emptyText}</p>
        ) : (
          <pre className="whitespace-pre-wrap break-words text-xs leading-6 text-gray-700">
            {JSON.stringify(data, null, 2)}
          </pre>
        )}
      </div>
    </div>
  );
}

export default function AuditLogsPage() {
  const [logs, setLogs] = useState([]);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 0,
  });

  // Pencarian
  const [searchInput, setSearchInput] = useState("");
  const [appliedSearch, setAppliedSearch] = useState("");

  // Filter
  const [filters, setFilters] = useState({
    action: "",
    table_name: "",
    start_date: "",
    end_date: "",
  });

  // Pagination
  const [page, setPage] = useState(1);

  // Detail modal
  const [selectedLog, setSelectedLog] = useState(null);

  // Loading dan error
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  // Mengambil data audit logs
  const fetchLogs = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (appliedSearch) {
        params.set("search", appliedSearch);
      }

      Object.entries(filters).forEach(([key, value]) => {
        if (value) {
          params.set(key, value);
        }
      });

      const response = await fetch(
        `/api/audit-logs?${params.toString()}`,
        {
          method: "GET",
          credentials: "include",
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data audit logs."
        );
      }

      setLogs(Array.isArray(result.data) ? result.data : []);

      setPagination(
        result.pagination || {
          page: 1,
          limit: 10,
          total: 0,
          total_pages: 0,
        }
      );
    } catch (err) {
      setLogs([]);
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setLoading(false);
    }
  }, [page, appliedSearch, filters]);

  // Memanggil API ketika parameter pencarian/filter/halaman berubah
  useEffect(() => {
    fetchLogs();
  }, [fetchLogs]);

  // Mengubah filter
  function handleFilterChange(event) {
    const { name, value } = event.target;

    setFilters((current) => ({
      ...current,
      [name]: value,
    }));

    setPage(1);
  }

  // Menjalankan pencarian
  function handleSearch(event) {
    event.preventDefault();

    setPage(1);
    setAppliedSearch(searchInput.trim());
  }

  // Mereset pencarian dan filter
  function resetFilters() {
    setSearchInput("");
    setAppliedSearch("");

    setFilters({
      action: "",
      table_name: "",
      start_date: "",
      end_date: "",
    });

    setPage(1);
  }

  const totalPages = Number(pagination.total_pages) || 0;

  return (
    <div className="space-y-6 p-4 sm:p-6">
      {/* PAGE HEADER */}
      <div>
        <p className="text-sm font-medium text-blue-600">
          Manajemen Sistem
        </p>

        <h1 className="mt-1 text-2xl font-bold text-gray-900">
          Audit Logs
        </h1>

        <p className="mt-1 text-sm text-gray-500">
          Pantau riwayat aktivitas dan perubahan data dalam sistem.
        </p>
      </div>

      {/* SUMMARY */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Total aktivitas ditemukan
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {loading
              ? "..."
              : Number(pagination.total || 0).toLocaleString("id-ID")}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Halaman saat ini
          </p>

          <p className="mt-2 text-2xl font-bold text-gray-900">
            {pagination.page || 1}

            <span className="ml-2 text-sm font-normal text-gray-400">
              dari {totalPages || 1}
            </span>
          </p>
        </div>
      </div>

      {/* FILTER SECTION */}
      <section className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="mb-5">
          <h2 className="font-semibold text-gray-900">
            Filter aktivitas
          </h2>

          <p className="mt-1 text-sm text-gray-500">
            Cari dan filter riwayat aktivitas berdasarkan kriteria tertentu.
          </p>
        </div>

        <form onSubmit={handleSearch} className="space-y-4">
          {/* SEARCH */}
          <div>
            <label className="mb-1.5 block text-sm font-medium text-gray-700">
              Pencarian
            </label>

            <input
              type="text"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Cari nama pengguna, aktivitas, atau record ID..."
              className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>

          {/* FILTERS */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700 cursor-pointer">
                Jenis aktivitas
              </label>

              <select
                name="action"
                value={filters.action}
                onChange={handleFilterChange}
                className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="">Semua aktivitas</option>

                {ACTION_OPTIONS.map((action) => (
                  <option key={action} value={action}>
                    {action}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Tabel
              </label>

              <select
                name="table_name"
                value={filters.table_name}
                onChange={handleFilterChange}
                className="w-full rounded-xl border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none focus:border-blue-500 cursor-pointer"
              >
                <option value="">Semua tabel</option>

                {TABLE_OPTIONS.map((table) => (
                  <option key={table} value={table}>
                    {table.replaceAll("_", " ")}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700 ">
                Dari tanggal
              </label>

              <input
                type="date"
                name="start_date"
                value={filters.start_date}
                max={filters.end_date || undefined}
                onChange={handleFilterChange}
                className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 cursor-pointer"
              />
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-medium text-gray-700">
                Sampai tanggal
              </label>

              <input
                type="date"
                name="end_date"
                value={filters.end_date}
                min={filters.start_date || undefined}
                onChange={handleFilterChange}
                className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500 cursor-pointer"
              />
            </div>
          </div>

          {/* BUTTONS */}
          <div className="flex flex-wrap gap-2">
            <button
              type="submit"
              className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 cursor-pointer"
            >
              Cari aktivitas
            </button>

            <button
              type="button"
              onClick={resetFilters}
              className="rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-700 transition hover:bg-gray-50 cursor-pointer"
            >
              Reset filter
            </button>
          </div>
        </form>
      </section>

      {/* AUDIT LOG TABLE */}
      <section className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 px-5 py-4">
          <div>
            <h2 className="font-semibold text-gray-900">
              Riwayat aktivitas
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Data terbaru ditampilkan terlebih dahulu.
            </p>
          </div>

          <button
            type="button"
            onClick={fetchLogs}
            disabled={loading}
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Memuat..." : "Muat ulang"}
          </button>
        </div>

        {/* ERROR */}
        {error && (
          <div className="m-5 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
            {error}
          </div>
        )}

        {/* TABLE */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Waktu</th>
                <th className="px-5 py-4 font-semibold">Pengguna</th>
                <th className="px-5 py-4 font-semibold">Aktivitas</th>
                <th className="px-5 py-4 font-semibold">Tabel</th>
                <th className="px-5 py-4 font-semibold">Record ID</th>
                <th className="px-5 py-4 text-right font-semibold">
                  Detail
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Memuat data audit logs...
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Tidak ada aktivitas yang ditemukan.
                  </td>
                </tr>
              ) : (
                logs.map((log) => (
                  <tr
                    key={log.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="whitespace-nowrap px-5 py-4 text-gray-600">
                      {formatDate(log.created_at)}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">
                        {log.user_name || "Pengguna tidak tersedia"}
                      </p>

                      <p className="mt-1 text-xs text-gray-500">
                        {log.user_email || "-"}
                      </p>
                    </td>

                    <td className="px-5 py-4">
                      <ActionBadge action={log.action} />
                    </td>

                    <td className="px-5 py-4 capitalize text-gray-700">
                      {(log.table_name || "-").replaceAll("_", " ")}
                    </td>

                    <td className="max-w-[180px] truncate px-5 py-4 font-mono text-xs text-gray-500">
                      {log.record_id || "-"}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <button
                        type="button"
                        onClick={() => setSelectedLog(log)}
                        className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-700 transition hover:bg-blue-50 cursor-pointer"
                      >
                        Lihat detail
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-gray-200 px-5 py-4">
          <p className="text-sm text-gray-500">
            Total {pagination.total || 0} aktivitas
          </p>

          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={page <= 1 || loading}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-sm text-gray-600">
              {pagination.page || 1} / {totalPages || 1}
            </span>

            <button
              type="button"
              disabled={page >= totalPages || loading || totalPages === 0}
              onClick={() => setPage((current) => current + 1)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </section>

      {/* DETAIL MODAL */}
      {selectedLog && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setSelectedLog(null);
            }
          }}
        >
          <div className="max-h-[90vh] w-full max-w-4xl overflow-y-auto rounded-2xl bg-white shadow-xl">
            {/* MODAL HEADER */}
            <div className="sticky top-0 flex items-center justify-between border-b border-gray-200 bg-white px-5 py-4">
              <div>
                <h2 className="font-bold text-gray-900">
                  Detail aktivitas
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  ID: {selectedLog.id}
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedLog(null)}
                className="rounded-lg px-3 py-2 text-sm font-semibold text-gray-500 transition hover:bg-gray-100"
              >
                Tutup
              </button>
            </div>

            {/* MODAL CONTENT */}
            <div className="space-y-5 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <p className="text-xs text-gray-500">Pengguna</p>

                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {selectedLog.user_name || "Pengguna tidak tersedia"}
                  </p>

                  <p className="text-xs text-gray-500">
                    {selectedLog.user_email || "-"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">Waktu</p>

                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {formatDate(selectedLog.created_at)}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">Aktivitas</p>

                  <div className="mt-1">
                    <ActionBadge action={selectedLog.action} />
                  </div>
                </div>

                <div>
                  <p className="text-xs text-gray-500">Tabel</p>

                  <p className="mt-1 text-sm font-semibold capitalize text-gray-900">
                    {(selectedLog.table_name || "-").replaceAll("_", " ")}
                  </p>
                </div>

                <div className="sm:col-span-2">
                  <p className="text-xs text-gray-500">Record ID</p>

                  <p className="mt-1 break-all font-mono text-xs text-gray-700">
                    {selectedLog.record_id || "-"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">IP Address</p>

                  <p className="mt-1 text-sm text-gray-700">
                    {selectedLog.ip_address || "-"}
                  </p>
                </div>

                <div>
                  <p className="text-xs text-gray-500">User Agent</p>

                  <p className="mt-1 break-words text-xs text-gray-700">
                    {selectedLog.user_agent || "-"}
                  </p>
                </div>
              </div>

              {/* OLD DATA & NEW DATA */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <JsonPanel
                  title="Data sebelum perubahan (Old Data)"
                  value={selectedLog.old_data}
                  emptyText="Tidak ada data sebelumnya."
                />

                <JsonPanel
                  title="Data setelah perubahan (New Data)"
                  value={selectedLog.new_data}
                  emptyText="Tidak ada data baru."
                />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
