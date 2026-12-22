
"use client";

import { useCallback, useEffect, useState } from "react";

const today = new Date().toLocaleDateString("en-CA");

const initialForm = {
  issue_date: today,
  purpose: "",
  notes: "",
  items: [],
};

function formatDate(date) {
  if (!date) return "-";

  return new Date(date).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value || 0));
}

function Modal({ title, children, onClose, width = "max-w-2xl" }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className={`max-h-[90vh] w-full ${width} overflow-y-auto rounded-2xl bg-white shadow-xl`}>
        <div className="sticky top-0 flex items-center justify-between border-b bg-white px-6 py-4">
          <h2 className="text-lg font-bold text-gray-800">{title}</h2>
          <button
            onClick={onClose}
            className="text-2xl text-gray-400 hover:text-gray-700"
          >
            &times;
          </button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

export default function StockIssuesPage() {
  const [issues, setIssues] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
  });

  const [showForm, setShowForm] = useState(false);
  const [selectedIssue, setSelectedIssue] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [form, setForm] = useState(initialForm);

  const [confirmSubmit, setConfirmSubmit] = useState(false);

  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("");

  const fetchIssues = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) params.set("search", search.trim());
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);

      const response = await fetch(`/api/stock-issues?${params}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data pengeluaran.");
      }

      setIssues(result.data || []);
      setPagination(
        result.pagination || { total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(err.message);
      setIssues([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, startDate, endDate]);

  const fetchProducts = useCallback(async () => {
    try {
      const response = await fetch("/api/products?limit=100");
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil produk.");
      }

      const productList = Array.isArray(result.data)
        ? result.data
        : [];

      setProducts(productList.filter((product) => product.is_active));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  function resetForm() {
    setForm({
      ...initialForm,
      items: [],
    });
    setProductSearch("");
    setSelectedProduct("");
  }

  function closeForm() {
    setShowForm(false);
    setConfirmSubmit(false);
    resetForm();
  }

  function addProduct() {
    if (!selectedProduct) {
      setError("Pilih produk terlebih dahulu.");
      return;
    }

    const product = products.find(
      (item) => item.id === selectedProduct
    );

    if (!product) return;

    const alreadyAdded = form.items.some(
      (item) => item.product_id === product.id
    );

    if (alreadyAdded) {
      setError("Produk tersebut sudah dimasukkan.");
      return;
    }

    if (Number(product.stock_quantity) <= 0) {
      setError("Produk tidak memiliki stok tersedia.");
      return;
    }

    setError("");

    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          product_id: product.id,
          sku: product.sku,
          name: product.name,
          unit: product.unit,
          stock_quantity: Number(product.stock_quantity),
          quantity: 1,
        },
      ],
    }));

    setSelectedProduct("");
    setProductSearch("");
  }

  function updateQuantity(productId, quantity) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.product_id === productId
          ? {
              ...item,
              quantity: quantity,
            }
          : item
      ),
    }));
  }

  function removeProduct(productId) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter(
        (item) => item.product_id !== productId
      ),
    }));
  }

  function validateForm() {
    if (!form.purpose.trim()) {
      setError("Tujuan pengeluaran wajib diisi.");
      return false;
    }

    if (form.purpose.trim().length > 150) {
      setError("Tujuan maksimal 150 karakter.");
      return false;
    }

    if (form.items.length === 0) {
      setError("Tambahkan minimal satu produk.");
      return false;
    }

    for (const item of form.items) {
      const quantity = Number(item.quantity);

      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        setError(`Jumlah ${item.name} harus berupa bilangan bulat positif.`);
        return false;
      }

      if (quantity > item.stock_quantity) {
        setError(
          `Stok ${item.name} tidak mencukupi. Stok tersedia: ${formatNumber(item.stock_quantity)}.`
        );
        return false;
      }
    }

    return true;
  }

  async function submitIssue() {
    if (!validateForm()) {
      setConfirmSubmit(false);
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        issue_date: form.issue_date || undefined,
        purpose: form.purpose.trim(),
        notes: form.notes.trim(),
        items: form.items.map((item) => ({
          product_id: item.product_id,
          quantity: Number(item.quantity),
        })),
      };

      const response = await fetch("/api/stock-issues", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mencatat pengeluaran."
        );
      }

      closeForm();
      setSuccess("Pengeluaran barang berhasil dicatat.");

      await Promise.all([
        fetchIssues(),
        fetchProducts(),
      ]);

      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err.message);
      setConfirmSubmit(false);
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(issueId) {
    setLoadingDetail(true);
    setSelectedIssue(null);

    try {
      const response = await fetch(
        `/api/stock-issues/${issueId}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil detail pengeluaran."
        );
      }

      setSelectedIssue(result.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  const filteredProducts = products.filter((product) => {
    const keyword = productSearch.toLowerCase();

    return (
      product.name?.toLowerCase().includes(keyword) ||
      product.sku?.toLowerCase().includes(keyword)
    );
  });

  const totalQuantity = issues.reduce(
    (total, issue) => total + Number(issue.total_quantity || 0),
    0
  );

  const totalProducts = issues.reduce(
    (total, issue) => total + Number(issue.total_products || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Barang Keluar
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Catat pengeluaran stok selain transaksi penjualan.
          </p>
        </div>

        <button
          onClick={() => {
            setError("");
            resetForm();
            setShowForm(true);
          }}
          className="rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
        >
          + Catat Barang Keluar
        </button>
      </div>

      {/* NOTIFICATION */}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button onClick={() => setError("")}>×</button>
        </div>
      )}

      {success && (
        <div className="flex items-center justify-between rounded-xl border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          <span>{success}</span>
          <button onClick={() => setSuccess("")}>×</button>
        </div>
      )}

      {/* STATISTICS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Total Transaksi
          </p>
          <p className="mt-2 text-2xl font-bold text-gray-800">
            {formatNumber(pagination.total)}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Produk Keluar (Halaman Ini)
          </p>
          <p className="mt-2 text-2xl font-bold text-gray-800">
            {formatNumber(totalProducts)}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Jumlah Barang Keluar (Halaman Ini)
          </p>
          <p className="mt-2 text-2xl font-bold text-blue-600">
            {formatNumber(totalQuantity)}
          </p>
        </div>
      </div>

      {/* FILTER */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-4">
          <div className="md:col-span-2">
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Cari Pengeluaran
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Nomor pengeluaran atau tujuan..."
              className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Dari Tanggal
            </label>
            <input
              type="date"
              value={startDate}
              max={endDate || undefined}
              onChange={(e) => {
                setStartDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Sampai Tanggal
            </label>
            <input
              type="date"
              value={endDate}
              min={startDate || undefined}
              onChange={(e) => {
                setEndDate(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            onClick={() => {
              setSearch("");
              setStartDate("");
              setEndDate("");
              setPage(1);
            }}
            className="text-sm font-medium text-gray-500 hover:text-blue-600"
          >
            Reset Filter
          </button>
        </div>
      </div>

      {/* TABLE */}
      <div className="overflow-hidden rounded-2xl border border-gray-200 bg-white">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold text-gray-800">
            Riwayat Pengeluaran
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-500">
              <tr>
                <th className="px-5 py-4 font-medium">No.</th>
                <th className="px-5 py-4 font-medium">Nomor Pengeluaran</th>
                <th className="px-5 py-4 font-medium">Tanggal</th>
                <th className="px-5 py-4 font-medium">Tujuan</th>
                <th className="px-5 py-4 font-medium">Total Produk</th>
                <th className="px-5 py-4 font-medium">Total Kuantitas</th>
                <th className="px-5 py-4 font-medium">Dicatat Oleh</th>
                <th className="px-5 py-4 text-center font-medium">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-gray-500">
                    Memuat data...
                  </td>
                </tr>
              ) : issues.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-gray-500">
                    Belum ada data pengeluaran barang.
                  </td>
                </tr>
              ) : (
                issues.map((issue, index) => (
                  <tr key={issue.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4 text-gray-500">
                      {(page - 1) * 10 + index + 1}
                    </td>
                    <td className="px-5 py-4 font-semibold text-blue-600">
                      {issue.issue_number}
                    </td>
                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(issue.issue_date)}
                    </td>
                    <td className="max-w-[200px] truncate px-5 py-4 text-gray-700">
                      {issue.purpose}
                    </td>
                    <td className="px-5 py-4 text-gray-600">
                      {formatNumber(issue.total_products)}
                    </td>
                    <td className="px-5 py-4 font-semibold text-gray-700">
                      {formatNumber(issue.total_quantity)}
                    </td>
                    <td className="px-5 py-4 text-gray-600">
                      {issue.issued_by_name}
                    </td>
                    <td className="px-5 py-4 text-center">
                      <button
                        onClick={() => openDetail(issue.id)}
                        className="rounded-lg border border-blue-200 px-3 py-2 text-xs font-semibold text-blue-600 hover:bg-blue-50"
                      >
                        Detail
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* PAGINATION */}
        <div className="flex flex-col items-center justify-between gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row">
          <p className="text-sm text-gray-500">
            Total {formatNumber(pagination.total)} transaksi
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((prev) => prev - 1)}
              className="rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-sm text-gray-600">
              {page} / {Math.max(1, pagination.totalPages)}
            </span>

            <button
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((prev) => prev + 1)}
              className="rounded-lg border px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {/* CREATE FORM */}
      {showForm && (
        <Modal
          title="Catat Barang Keluar"
          onClose={closeForm}
          width="max-w-4xl"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Tanggal Pengeluaran
                </label>
                <input
                  type="date"
                  value={form.issue_date}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      issue_date: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Tujuan Pengeluaran *
                </label>
                <input
                  type="text"
                  maxLength={150}
                  value={form.purpose}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      purpose: e.target.value,
                    }))
                  }
                  placeholder="Contoh: Barang rusak"
                  className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            {/* PRODUCT SELECTOR */}
            <div className="rounded-xl border border-gray-200 p-4">
              <h3 className="mb-3 font-semibold text-gray-800">
                Tambahkan Produk
              </h3>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_auto]">
                <div className="space-y-2">
                  <input
                    type="text"
                    value={productSearch}
                    onChange={(e) => setProductSearch(e.target.value)}
                    placeholder="Cari nama produk atau SKU..."
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                  />

                  <select
                    value={selectedProduct}
                    onChange={(e) => setSelectedProduct(e.target.value)}
                    className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                  >
                    <option value="">Pilih produk</option>
                    {filteredProducts.map((product) => (
                      <option key={product.id} value={product.id}>
                        {product.name} ({product.sku}) - Stok: {formatNumber(product.stock_quantity)}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={addProduct}
                  className="self-end rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700"
                >
                  + Tambahkan
                </button>
              </div>
            </div>

            {/* SELECTED PRODUCTS */}
            <div>
              <h3 className="mb-3 font-semibold text-gray-800">
                Daftar Produk Keluar
              </h3>

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full min-w-[600px] text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Produk</th>
                      <th className="px-4 py-3">Stok Tersedia</th>
                      <th className="px-4 py-3">Jumlah Keluar</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {form.items.length === 0 ? (
                      <tr>
                        <td colSpan="4" className="px-4 py-8 text-center text-gray-400">
                          Belum ada produk yang ditambahkan.
                        </td>
                      </tr>
                    ) : (
                      form.items.map((item) => (
                        <tr key={item.product_id}>
                          <td className="px-4 py-3">
                            <p className="font-medium text-gray-800">
                              {item.name}
                            </p>
                            <p className="text-xs text-gray-500">
                              {item.sku}
                            </p>
                          </td>

                          <td className="px-4 py-3 text-gray-600">
                            {formatNumber(item.stock_quantity)} {item.unit}
                          </td>

                          <td className="px-4 py-3">
                            <input
                              type="number"
                              min="1"
                              max={item.stock_quantity}
                              step="1"
                              value={item.quantity}
                              onChange={(e) =>
                                updateQuantity(
                                  item.product_id,
                                  e.target.value
                                )
                              }
                              className="w-24 rounded-lg border border-gray-300 px-3 py-2"
                            />
                          </td>

                          <td className="px-4 py-3 text-center">
                            <button
                              onClick={() => removeProduct(item.product_id)}
                              className="text-sm font-medium text-red-600 hover:text-red-800"
                            >
                              Hapus
                            </button>
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </div>
            </div>

            {/* NOTES */}
            <div>
              <label className="mb-2 block text-sm font-medium text-gray-700">
                Catatan
              </label>
              <textarea
                rows="3"
                value={form.notes}
                onChange={(e) =>
                  setForm((prev) => ({
                    ...prev,
                    notes: e.target.value,
                  }))
                }
                placeholder="Catatan tambahan (opsional)"
                className="w-full rounded-xl border border-gray-300 px-4 py-3 text-sm"
              />
            </div>

            <div className="flex flex-col-reverse justify-end gap-3 border-t pt-4 sm:flex-row">
              <button
                onClick={closeForm}
                className="rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
              >
                Batal
              </button>

              <button
                onClick={() => {
                  if (validateForm()) {
                    setConfirmSubmit(true);
                  }
                }}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Simpan Pengeluaran
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* CONFIRMATION MODAL */}
      {confirmSubmit && (
        <Modal
          title="Konfirmasi Pengeluaran"
          onClose={() => setConfirmSubmit(false)}
          width="max-w-lg"
        >
          <div className="space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm text-amber-800">
                Apakah kamu yakin ingin mencatat pengeluaran ini? Stok produk
                akan langsung berkurang setelah transaksi berhasil.
              </p>
            </div>

            <div className="space-y-2 text-sm text-gray-600">
              <p>
                <strong>Tujuan:</strong> {form.purpose}
              </p>
              <p>
                <strong>Total jenis produk:</strong> {form.items.length}
              </p>
              <p>
                <strong>Total kuantitas:</strong>{" "}
                {formatNumber(
                  form.items.reduce(
                    (total, item) => total + (Number(item.quantity) || 0),
                    0
                  )
                )}
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t pt-4">
              <button
                disabled={saving}
                onClick={() => setConfirmSubmit(false)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-600"
              >
                Kembali
              </button>

              <button
                disabled={saving}
                onClick={submitIssue}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Ya, Catat Pengeluaran"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* DETAIL LOADING */}
      {loadingDetail && (
        <Modal title="Detail Pengeluaran" onClose={() => setLoadingDetail(false)}>
          <div className="py-10 text-center text-gray-500">
            Memuat detail pengeluaran...
          </div>
        </Modal>
      )}

      {/* DETAIL MODAL */}
      {selectedIssue && (
        <Modal
          title="Detail Pengeluaran"
          onClose={() => setSelectedIssue(null)}
          width="max-w-4xl"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Nomor Pengeluaran</p>
                <p className="mt-1 font-bold text-blue-600">
                  {selectedIssue.issue_number}
                </p>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Tanggal Pengeluaran</p>
                <p className="mt-1 font-semibold text-gray-800">
                  {formatDate(selectedIssue.issue_date)}
                </p>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Tujuan</p>
                <p className="mt-1 font-semibold text-gray-800">
                  {selectedIssue.purpose}
                </p>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Dicatat Oleh</p>
                <p className="mt-1 font-semibold text-gray-800">
                  {selectedIssue.issued_by_name}
                </p>
              </div>
            </div>

            <div>
              <h3 className="mb-3 font-semibold text-gray-800">
                Produk yang Dikeluarkan
              </h3>

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Produk</th>
                      <th className="px-4 py-3">Stok Sebelum</th>
                      <th className="px-4 py-3">Jumlah Keluar</th>
                      <th className="px-4 py-3">Stok Sesudah</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {selectedIssue.items?.map((item) => (
                      <tr key={item.id}>
                        <td className="px-4 py-3">
                          <p className="font-medium text-gray-800">
                            {item.product_name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {item.sku}
                          </p>
                        </td>

                        <td className="px-4 py-3 text-gray-600">
                          {formatNumber(item.stock_before)} {item.unit}
                        </td>

                        <td className="px-4 py-3 font-semibold text-red-600">
                          -{formatNumber(item.quantity)} {item.unit}
                        </td>

                        <td className="px-4 py-3 font-semibold text-green-600">
                          {formatNumber(item.stock_after)} {item.unit}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-gray-200 p-4">
                <p className="text-xs text-gray-500">Total Jenis Produk</p>
                <p className="mt-1 text-xl font-bold text-gray-800">
                  {formatNumber(selectedIssue.total_products)}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <p className="text-xs text-gray-500">Total Kuantitas</p>
                <p className="mt-1 text-xl font-bold text-gray-800">
                  {formatNumber(selectedIssue.total_quantity)}
                </p>
              </div>
            </div>

            {selectedIssue.notes && (
              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-sm font-semibold text-gray-700">
                  Catatan
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">
                  {selectedIssue.notes}
                </p>
              </div>
            )}

            <div className="flex justify-end border-t pt-4">
              <button
                onClick={() => setSelectedIssue(null)}
                className="rounded-xl bg-gray-100 px-5 py-2.5 text-sm font-semibold text-gray-700 hover:bg-gray-200"
              >
                Tutup
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
