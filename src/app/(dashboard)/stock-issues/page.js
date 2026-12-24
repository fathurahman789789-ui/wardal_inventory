"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const today = () => {
  const date = new Date();
  const localDate = new Date(
    date.getTime() - date.getTimezoneOffset() * 60000
  );

  return localDate.toISOString().slice(0, 10);
};

const initialForm = {
  issue_date: today(),
  purpose: "",
  notes: "",
  items: [],
};

const formatDate = (value) => {
  if (!value) return "-";

  return new Date(
    `${String(value).slice(0, 10)}T00:00:00`
  ).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
};

const formatNumber = (value) =>
  Number(value || 0).toLocaleString("id-ID");

export default function StockIssuesPage() {
  const [issues, setIssues] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [dateFilter, setDateFilter] = useState("");

  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [formOpen, setFormOpen] = useState(false);
  const [form, setForm] = useState(initialForm);
  const [selectedProduct, setSelectedProduct] = useState("");

  const [confirmOpen, setConfirmOpen] = useState(false);

  const [detailIssue, setDetailIssue] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  // Alert khusus di dalam form
  const [formAlert, setFormAlert] = useState({
    type: "",
    message: "",
  });

  // Notifikasi sukses di luar form
  const [successNotification, setSuccessNotification] = useState("");

  // =====================================================
  // NOTIFICATION
  // =====================================================

  const showFormAlert = (message, type = "error") => {
    setFormAlert({
      type,
      message,
    });
  };

  const clearFormAlert = () => {
    setFormAlert({
      type: "",
      message: "",
    });
  };

  const showSuccess = (message) => {
    setSuccessNotification(message);

    window.setTimeout(() => {
      setSuccessNotification("");
    }, 3500);
  };

  // =====================================================
  // FETCH ISSUES
  // =====================================================

  const fetchIssues = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (dateFilter) {
        params.set("date", dateFilter);
      }

      const response = await fetch(
        `/api/stock-issues?${params.toString()}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil riwayat pengeluaran."
        );
      }

      setIssues(result.data || []);

      setPagination(
        result.pagination || {
          page: 1,
          limit: 10,
          total: result.data?.length || 0,
          totalPages: 1,
        }
      );
    } catch (error) {
      console.error("Fetch stock issues:", error);
    } finally {
      setLoading(false);
    }
  }, [page, search, dateFilter]);

  // =====================================================
  // FETCH PRODUCTS
  // =====================================================

  const fetchProducts = useCallback(async () => {
    try {
      setLoadingProducts(true);

      const response = await fetch("/api/products?limit=100", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data produk."
        );
      }

      setProducts(
        (result.data || []).filter(
          (product) => product.is_active
        )
      );
    } catch (error) {
      console.error("Fetch products:", error);

      if (formOpen) {
        showFormAlert(error.message);
      }
    } finally {
      setLoadingProducts(false);
    }
  }, [formOpen]);

  useEffect(() => {
    fetchIssues();
  }, [fetchIssues]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // =====================================================
  // STATISTICS
  // =====================================================

  const statistics = useMemo(() => {
    const totalQuantity = issues.reduce(
      (total, issue) =>
        total + Number(issue.total_quantity || 0),
      0
    );

    return {
      totalTransactions: pagination.total,
      totalQuantity,
      availableProducts: products.length,
    };
  }, [issues, pagination.total, products.length]);

  // =====================================================
  // FORM
  // =====================================================

  const openForm = async () => {
    clearFormAlert();

    setForm({
      ...initialForm,
      issue_date: today(),
      items: [],
    });

    setSelectedProduct("");
    setConfirmOpen(false);
    setFormOpen(true);

    await fetchProducts();
  };

  const closeForm = () => {
    if (saving) return;

    setFormOpen(false);
    setConfirmOpen(false);
    setForm(initialForm);
    setSelectedProduct("");
    clearFormAlert();
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));

    clearFormAlert();
  };

  // =====================================================
  // ADD PRODUCT
  // =====================================================

  const addProduct = () => {
    clearFormAlert();

    if (!selectedProduct) {
      showFormAlert("Pilih produk terlebih dahulu.");
      return;
    }

    const product = products.find(
      (item) => String(item.id) === String(selectedProduct)
    );

    if (!product) {
      showFormAlert("Produk tidak ditemukan.");
      return;
    }

    const existingItem = form.items.find(
      (item) => String(item.product_id) === String(product.id)
    );

    if (existingItem) {
      showFormAlert(
        "Produk tersebut sudah ada dalam daftar pengeluaran."
      );
      return;
    }

    const availableStock = Number(product.stock_quantity);

    if (availableStock <= 0) {
      showFormAlert(
        `Stok ${product.name} tidak mencukupi. Stok tersedia saat ini 0 ${product.unit}.`
      );
      return;
    }

    setForm((previous) => ({
      ...previous,
      items: [
        ...previous.items,
        {
          product_id: product.id,
          sku: product.sku,
          product_name: product.name,
          stock_quantity: availableStock,
          unit: product.unit,
          quantity: "1",
        },
      ],
    }));

    setSelectedProduct("");
    clearFormAlert();
  };

  // =====================================================
  // UPDATE QUANTITY
  // =====================================================

  const updateQuantity = (productId, value) => {
    const currentItem = form.items.find(
      (item) => String(item.product_id) === String(productId)
    );

    if (!currentItem) return;

    if (value === "") {
      setForm((previous) => ({
        ...previous,
        items: previous.items.map((item) =>
          String(item.product_id) === String(productId)
            ? { ...item, quantity: "" }
            : item
        ),
      }));

      clearFormAlert();
      return;
    }

    const quantity = Number(value);

    if (!Number.isSafeInteger(quantity) || quantity <= 0) {
      showFormAlert(
        "Jumlah pengeluaran harus berupa bilangan bulat positif."
      );
      return;
    }

    const availableStock = Number(currentItem.stock_quantity);

    if (quantity > availableStock) {
      showFormAlert(
        `Stok ${currentItem.product_name} tidak mencukupi. Stok tersedia hanya ${formatNumber(
          availableStock
        )} ${currentItem.unit}. Jumlah yang diminta ${formatNumber(
          quantity
        )} ${currentItem.unit}.`
      );

      return;
    }

    setForm((previous) => ({
      ...previous,
      items: previous.items.map((item) =>
        String(item.product_id) === String(productId)
          ? { ...item, quantity: String(quantity) }
          : item
      ),
    }));

    clearFormAlert();
  };

  // =====================================================
  // REMOVE PRODUCT
  // =====================================================

  const removeProduct = (productId) => {
    setForm((previous) => ({
      ...previous,
      items: previous.items.filter(
        (item) => String(item.product_id) !== String(productId)
      ),
    }));

    clearFormAlert();
  };

  // =====================================================
  // VALIDATE FORM
  // =====================================================

  const validateForm = () => {
    clearFormAlert();

    if (!form.issue_date) {
      showFormAlert("Tanggal pengeluaran wajib diisi.");
      return false;
    }

    if (!form.purpose.trim()) {
      showFormAlert("Tujuan pengeluaran wajib diisi.");
      return false;
    }

    if (form.purpose.trim().length > 150) {
      showFormAlert(
        "Tujuan pengeluaran maksimal 150 karakter."
      );
      return false;
    }

    if (form.items.length === 0) {
      showFormAlert(
        "Tambahkan minimal satu produk."
      );
      return false;
    }

    for (const item of form.items) {
      const quantity = Number(item.quantity);
      const availableStock = Number(item.stock_quantity);

      if (!Number.isSafeInteger(quantity) || quantity <= 0) {
        showFormAlert(
          `Jumlah pengeluaran ${item.product_name} tidak valid.`
        );
        return false;
      }

      if (quantity > availableStock) {
        showFormAlert(
          `Stok ${item.product_name} tidak mencukupi. Stok tersedia ${formatNumber(
            availableStock
          )} ${item.unit}, sedangkan jumlah pengeluaran ${formatNumber(
            quantity
          )} ${item.unit}.`
        );

        return false;
      }
    }

    return true;
  };

  const handlePrepareSubmit = () => {
    if (!validateForm()) return;

    setConfirmOpen(true);
  };

  // =====================================================
  // SUBMIT ISSUE
  // =====================================================

  const submitIssue = async () => {
    if (!validateForm()) {
      setConfirmOpen(false);
      return;
    }

    try {
      setSaving(true);
      clearFormAlert();

      const payload = {
        issue_date: form.issue_date,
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
        setConfirmOpen(false);

        showFormAlert(
          result.message ||
            "Gagal menyimpan pengeluaran barang."
        );

        return;
      }

      setConfirmOpen(false);
      setFormOpen(false);
      setForm(initialForm);
      setSelectedProduct("");
      clearFormAlert();

      showSuccess(
        result.message ||
          "Pengeluaran barang berhasil dicatat."
      );

      await Promise.all([
        fetchIssues(),
        fetchProducts(),
      ]);
    } catch (error) {
      setConfirmOpen(false);
      showFormAlert(error.message);
    } finally {
      setSaving(false);
    }
  };

  // =====================================================
  // DETAIL ISSUE
  // =====================================================

  const openDetail = async (issue) => {
    try {
      setDetailLoading(true);
      setDetailIssue(null);

      const response = await fetch(
        `/api/stock-issues/${issue.id}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil detail pengeluaran."
        );
      }

      setDetailIssue(result.data);
    } catch (error) {
      console.error("Detail stock issue:", error);
    } finally {
      setDetailLoading(false);
    }
  };

  const closeDetail = () => {
    setDetailIssue(null);
    setDetailLoading(false);
  };

  // =====================================================
  // FILTER
  // =====================================================

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleDateChange = (value) => {
    setDateFilter(value);
    setPage(1);
  };

  const totalFormQuantity = form.items.reduce(
    (total, item) =>
      total + (Number(item.quantity) || 0),
    0
  );

  const selectedProductData = products.find(
    (item) => String(item.id) === String(selectedProduct)
  );

  // =====================================================
  // RENDER
  // =====================================================

  return (
    <div className="space-y-6">

      {/* SUCCESS NOTIFICATION - DI LUAR FORM */}
      {successNotification && (
        <div className="fixed right-5 top-5 z-[110] w-full max-w-sm rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-700 shadow-lg">
          <div className="flex items-start gap-3">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-green-100 font-bold text-green-600">
              ✓
            </span>

            <div className="flex-1">
              <p className="font-semibold">Berhasil</p>
              <p className="mt-1">{successNotification}</p>
            </div>

            <button
              onClick={() => setSuccessNotification("")}
              className="text-lg font-semibold text-green-600"
            >
              &times;
            </button>
          </div>
        </div>
      )}

      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Barang Keluar
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Catat pengeluaran barang selain transaksi penjualan.
          </p>
        </div>

        <button
          onClick={openForm}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 cursor-pointer"
        >
          + Tambah Barang Keluar
        </button>
      </div>

      {/* STATISTICS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Transaksi"
          value={formatNumber(statistics.totalTransactions)}
          description="Jumlah transaksi pengeluaran"
          color="blue"
        />

        <StatCard
          title="Total Barang Keluar"
          value={formatNumber(statistics.totalQuantity)}
          description="Jumlah unit pada halaman ini"
          color="red"
        />

        <StatCard
          title="Produk Aktif"
          value={formatNumber(statistics.availableProducts)}
          description="Produk yang dapat dipilih"
          color="green"
        />
      </div>

      {/* RIWAYAT PENGELUARAN */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Riwayat Pengeluaran
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Menampilkan {issues.length} dari {pagination.total} transaksi
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(event) =>
                handleSearchChange(event.target.value)
              }
              placeholder="Cari nomor atau tujuan..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />

            <input
              type="date"
              value={dateFilter}
              onChange={(event) =>
                handleDateChange(event.target.value)
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 cursor-pointer"
            />

            <button
              onClick={() => {
                setSearch("");
                setDateFilter("");
                setPage(1);
              }}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              Reset
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">
                  Nomor Pengeluaran
                </th>
                <th className="px-5 py-4 font-semibold">Tanggal</th>
                <th className="px-5 py-4 font-semibold">Tujuan</th>
                <th className="px-5 py-4 font-semibold">Total Produk</th>
                <th className="px-5 py-4 font-semibold">Total Kuantitas</th>
                <th className="px-5 py-4 font-semibold">Petugas</th>
                <th className="px-5 py-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Memuat riwayat pengeluaran...
                  </td>
                </tr>
              ) : issues.length === 0 ? (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Belum ada data pengeluaran barang.
                  </td>
                </tr>
              ) : (
                issues.map((issue) => (
                  <tr
                    key={issue.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="px-5 py-4 font-medium text-gray-900">
                      {issue.issue_number}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(issue.issue_date)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {issue.purpose}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatNumber(issue.total_products)}
                    </td>

                    <td className="px-5 py-4 font-medium text-gray-900">
                      {formatNumber(issue.total_quantity)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {issue.issued_by_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => openDetail(issue)}
                        className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-medium text-blue-600 cursor-pointer hover:bg-blue-50"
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
        <div className="flex flex-col gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            Halaman {pagination.page || page} dari{" "}
            {pagination.totalPages || 1}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() =>
                setPage((current) => Math.max(1, current - 1))
              }
              disabled={page <= 1 || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium disabled:opacity-40"
            >
              Sebelumnya
            </button>

            <button
              onClick={() =>
                setPage((current) =>
                  Math.min(
                    pagination.totalPages || 1,
                    current + 1
                  )
                )
              }
              disabled={
                page >= (pagination.totalPages || 1) || loading
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium disabled:opacity-40"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {/* =================================================
          MODAL FORM BARANG KELUAR
      ================================================= */}

      {formOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-xl bg-white shadow-xl">

            {/* HEADER FORM */}
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Tambah Barang Keluar
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  Masukkan informasi pengeluaran barang.
                </p>
              </div>

              <button
                onClick={closeForm}
                disabled={saving}
                className="text-2xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            {/* FORM CONTENT */}
            <div className="max-h-[75vh] space-y-5 overflow-y-auto p-6">

              {/* ALERT FORM */}
              {formAlert.message && (
                <div
                  className={`rounded-lg border p-4 ${
                    formAlert.type === "error"
                      ? "border-red-200 bg-red-50 text-red-700"
                      : "border-yellow-200 bg-yellow-50 text-yellow-700"
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 font-bold text-red-600">
                      !
                    </span>

                    <div className="flex-1">
                      <p className="text-sm font-semibold">
                        {formAlert.type === "error"
                          ? "Terjadi Kesalahan"
                          : "Peringatan"}
                      </p>

                      <p className="mt-1 text-sm leading-5">
                        {formAlert.message}
                      </p>
                    </div>

                    <button
                      type="button"
                      onClick={clearFormAlert}
                      className="text-lg font-semibold text-gray-400 hover:text-gray-700"
                    >
                      &times;
                    </button>
                  </div>
                </div>
              )}

              {/* INFORMASI TRANSAKSI */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField
                  label="Tanggal Pengeluaran"
                  required
                >
                  <input
                    type="date"
                    name="issue_date"
                    value={form.issue_date}
                    onChange={handleFormChange}
                    className="form-input"
                    required
                  />
                </FormField>

                <FormField
                  label="Tujuan Pengeluaran"
                  required
                >
                  <input
                    type="text"
                    name="purpose"
                    value={form.purpose}
                    onChange={handleFormChange}
                    maxLength={150}
                    placeholder="Contoh: Barang rusak"
                    className="form-input"
                    required
                  />
                </FormField>
              </div>

              {/* CATATAN */}
              <FormField label="Catatan">
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={handleFormChange}
                  rows={3}
                  placeholder="Catatan tambahan (opsional)"
                  className="form-input resize-none"
                />
              </FormField>

              {/* PILIH PRODUK */}
              <div className="rounded-lg border border-gray-200 p-4">
                <h3 className="mb-3 text-sm font-semibold text-gray-900">
                  Tambahkan Produk
                </h3>

                <div className="flex flex-col gap-3 sm:flex-row">
                  <select
                    value={selectedProduct}
                    onChange={(event) => {
                      setSelectedProduct(event.target.value);
                      clearFormAlert();
                    }}
                    disabled={loadingProducts}
                    className="form-input flex-1"
                  >
                    <option value="">
                      {loadingProducts
                        ? "Memuat produk..."
                        : "Pilih produk"}
                    </option>

                    {products.map((product) => (
                      <option
                        key={product.id}
                        value={product.id}
                      >
                        {product.name} ({product.sku}) - Stok:{" "}
                        {formatNumber(product.stock_quantity)}{" "}
                        {product.unit}
                      </option>
                    ))}
                  </select>

                  <button
                    type="button"
                    onClick={addProduct}
                    disabled={loadingProducts}
                    className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Tambahkan
                  </button>
                </div>

                {selectedProductData && (
                  <div className="mt-3 rounded-lg bg-blue-50 p-3 text-xs text-blue-700">
                    Stok tersedia:{" "}
                    <strong>
                      {formatNumber(
                        selectedProductData.stock_quantity
                      )}{" "}
                      {selectedProductData.unit}
                    </strong>
                  </div>
                )}
              </div>

              {/* DAFTAR PRODUK */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-900">
                    Daftar Produk Keluar
                  </h3>

                  <span className="text-xs text-gray-500">
                    {form.items.length} produk
                  </span>
                </div>

                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs text-gray-500">
                      <tr>
                        <th className="px-4 py-3 font-semibold">
                          Produk
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          Stok
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          Jumlah Keluar
                        </th>
                        <th className="px-4 py-3 font-semibold">
                          Sisa Stok
                        </th>
                        <th className="px-4 py-3 text-right font-semibold">
                          Aksi
                        </th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {form.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan="5"
                            className="px-4 py-8 text-center text-gray-400"
                          >
                            Belum ada produk yang ditambahkan.
                          </td>
                        </tr>
                      ) : (
                        form.items.map((item) => {
                          const quantity =
                            Number(item.quantity) || 0;

                          const remaining =
                            Number(item.stock_quantity) - quantity;

                          return (
                            <tr key={item.product_id}>
                              <td className="px-4 py-3">
                                <p className="font-medium text-gray-900">
                                  {item.product_name}
                                </p>

                                <p className="mt-1 text-xs text-gray-400">
                                  SKU: {item.sku}
                                </p>
                              </td>

                              <td className="px-4 py-3 text-gray-600">
                                {formatNumber(item.stock_quantity)}{" "}
                                {item.unit}
                              </td>

                              <td className="px-4 py-3">
                                <input
                                  type="number"
                                  min="1"
                                  max={item.stock_quantity}
                                  step="1"
                                  value={item.quantity}
                                  onChange={(event) =>
                                    updateQuantity(
                                      item.product_id,
                                      event.target.value
                                    )
                                  }
                                  className="w-24 rounded-lg border border-gray-300 px-2 py-1.5 text-sm outline-none focus:border-blue-500"
                                />
                              </td>

                              <td className="px-4 py-3">
                                <span
                                  className={`font-medium ${
                                    remaining < 0
                                      ? "text-red-600"
                                      : "text-green-600"
                                  }`}
                                >
                                  {formatNumber(remaining)}{" "}
                                  {item.unit}
                                </span>
                              </td>

                              <td className="px-4 py-3 text-right">
                                <button
                                  type="button"
                                  onClick={() =>
                                    removeProduct(item.product_id)
                                  }
                                  className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100"
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                </div>

                <div className="mt-3 flex justify-between rounded-lg bg-gray-50 px-4 py-3 text-sm">
                  <span className="font-medium text-gray-600">
                    Total barang keluar
                  </span>

                  <span className="font-bold text-gray-900">
                    {formatNumber(totalFormQuantity)} unit
                  </span>
                </div>
              </div>
            </div>

            {/* FOOTER FORM */}
            <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
              <button
                type="button"
                onClick={closeForm}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handlePrepareSubmit}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                Lanjutkan
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================
          MODAL KONFIRMASI
      ================================================= */}

      {confirmOpen && formOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">

            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-blue-600">
              <span className="text-xl">?</span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              Konfirmasi Pengeluaran
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              Apakah Anda yakin ingin mencatat pengeluaran{" "}
              <strong className="text-gray-800">
                {form.items.length} produk
              </strong>{" "}
              dengan total{" "}
              <strong className="text-gray-800">
                {formatNumber(totalFormQuantity)} unit
              </strong>
              ? Stok produk akan langsung dikurangi setelah transaksi
              berhasil.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmOpen(false)}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Periksa Kembali
              </button>

              <button
                onClick={submitIssue}
                disabled={saving}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Ya, Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* =================================================
          MODAL DETAIL TRANSAKSI
      ================================================= */}

      {(detailLoading || detailIssue) && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-2xl rounded-xl bg-white shadow-xl">

            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <h2 className="text-lg font-semibold text-gray-900">
                Detail Pengeluaran
              </h2>

              <button
                onClick={closeDetail}
                className="text-2xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            {detailLoading ? (
              <div className="p-10 text-center text-sm text-gray-500">
                Memuat detail transaksi...
              </div>
            ) : (
              <div className="space-y-5 p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DetailField
                    label="Nomor Pengeluaran"
                    value={detailIssue.issue_number}
                  />

                  <DetailField
                    label="Tanggal"
                    value={formatDate(detailIssue.issue_date)}
                  />

                  <DetailField
                    label="Tujuan"
                    value={detailIssue.purpose}
                  />

                  <DetailField
                    label="Petugas"
                    value={detailIssue.issued_by_name || "-"}
                  />
                </div>

                <DetailField
                  label="Catatan"
                  value={detailIssue.notes || "-"}
                />

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-gray-900">
                    Produk yang Dikeluarkan
                  </h3>

                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full min-w-[550px] text-left text-sm">
                      <thead className="bg-gray-50 text-xs text-gray-500">
                        <tr>
                          <th className="px-4 py-3 font-semibold">
                            Produk
                          </th>
                          <th className="px-4 py-3 font-semibold">
                            Stok Awal
                          </th>
                          <th className="px-4 py-3 font-semibold">
                            Jumlah Keluar
                          </th>
                          <th className="px-4 py-3 font-semibold">
                            Stok Akhir
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {(detailIssue.items || []).map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-gray-900">
                                {item.product_name}
                              </p>

                              <p className="mt-1 text-xs text-gray-400">
                                {item.sku}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-gray-600">
                              {formatNumber(item.stock_before)}
                            </td>

                            <td className="px-4 py-3 font-medium text-red-600">
                              -{formatNumber(item.quantity)}
                            </td>

                            <td className="px-4 py-3 font-medium text-green-600">
                              {formatNumber(item.stock_after)}
                            </td>
                          </tr>
                        ))}

                        {(!detailIssue.items ||
                          detailIssue.items.length === 0) && (
                          <tr>
                            <td
                              colSpan="4"
                              className="px-4 py-8 text-center text-gray-400"
                            >
                              Tidak ada detail produk.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            <div className="flex justify-end border-t border-gray-200 px-6 py-4">
              <button
                onClick={closeDetail}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* STYLE */}
      <style jsx>{`
        .form-input {
          width: 100%;
          border: 1px solid #d1d5db;
          border-radius: 0.5rem;
          padding: 0.625rem 0.75rem;
          font-size: 0.875rem;
          outline: none;
          background: white;
        }

        .form-input:focus {
          border-color: #3b82f6;
          box-shadow: 0 0 0 2px #dbeafe;
        }

        .form-input:disabled {
          background: #f9fafb;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
}

// =====================================================
// KOMPONEN TAMBAHAN
// =====================================================

function StatCard({ title, value, description, color }) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    red: "bg-red-50 text-red-600",
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-500">
          {title}
        </p>

        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}
        >
          {title.toUpperCase()}
        </span>
      </div>

      <p className="mt-3 text-2xl font-bold text-gray-900">
        {value}
      </p>

      <p className="mt-1 text-xs text-gray-500">
        {description}
      </p>
    </div>
  );
}

function FormField({ label, required, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-gray-700">
        {label}
        {required && (
          <span className="ml-1 text-red-500">*</span>
        )}
      </label>

      {children}
    </div>
  );
}

function DetailField({ label, value }) {
  return (
    <div>
      <p className="text-xs font-medium text-gray-400">
        {label}
      </p>

      <p className="mt-1 text-sm font-medium text-gray-800">
        {value || "-"}
      </p>
    </div>
  );
}
