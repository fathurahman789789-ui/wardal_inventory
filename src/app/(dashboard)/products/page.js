"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const initialForm = {
  sku: "",
  name: "",
  category_id: "",
  purchase_price: "0",
  selling_price: "0",
  minimum_stock: "0",
  unit: "PCS",
};

const NUMERIC_LIMITS = {
  purchase_price: {
    min: 0,
    max: 9999999999.99,
    integerOnly: false,
    label: "Harga beli",
  },
  selling_price: {
    min: 0,
    max: 9999999999.99,
    integerOnly: false,
    label: "Harga jual",
  },
  minimum_stock: {
    min: 0,
    max: 1000000,
    integerOnly: true,
    label: "Minimum stok",
  },
};

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export default function ProductsPage() {
  const [products, setProducts] = useState([]);
  const [categories, setCategories] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [deactivating, setDeactivating] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingProduct, setEditingProduct] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [confirmProduct, setConfirmProduct] = useState(null);

  const [notification, setNotification] = useState({
    type: "",
    message: "",
  });

  // Alert khusus untuk validasi form dan kesalahan API.
  const [formAlert, setFormAlert] = useState({
    open: false,
    title: "Periksa Kembali",
    message: "",
  });

  const showFormAlert = (message, title = "Periksa Kembali") => {
    setFormAlert({
      open: true,
      title,
      message,
    });
  };

  const closeFormAlert = () => {
    setFormAlert({
      open: false,
      title: "Periksa Kembali",
      message: "",
    });
  };

  const showNotification = (type, message) => {
    setNotification({ type, message });

    setTimeout(() => {
      setNotification({ type: "", message: "" });
    }, 3000);
  };

  // Mengambil produk berdasarkan pencarian, kategori, status, dan halaman.
  const fetchProducts = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
        status: statusFilter,
      });

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (categoryFilter) {
        params.set("category_id", categoryFilter);
      }

      const response = await fetch(
        `/api/products?${params.toString()}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data produk."
        );
      }

      setProducts(result.data || []);

      setPagination(
        result.pagination || {
          page: 1,
          limit: 10,
          total: result.data?.length || 0,
          totalPages: 1,
        }
      );
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setLoading(false);
    }
  }, [page, search, categoryFilter, statusFilter]);

  // Mengambil kategori aktif untuk pilihan form dan filter.
  const fetchCategories = useCallback(async () => {
    try {
      const response = await fetch("/api/categories", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil kategori."
        );
      }

      setCategories(
        (result.data || []).filter((item) => item.is_active)
      );
    } catch (error) {
      showNotification("error", error.message);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Statistik berdasarkan data pada halaman yang sedang ditampilkan.
  const statistics = useMemo(() => {
    return {
      total: pagination.total,

      lowStock: products.filter(
        (product) =>
          product.is_active &&
          Number(product.stock_quantity) <=
            Number(product.minimum_stock)
      ).length,

      totalStock: products.reduce(
        (total, product) =>
          total + Number(product.stock_quantity || 0),
        0
      ),
    };
  }, [products, pagination.total]);

  const openAddModal = () => {
    closeFormAlert();
    setEditingProduct(null);

    setForm({
      ...initialForm,
      category_id: categories[0]?.id || "",
    });

    setModalOpen(true);
  };

  const openEditModal = (product) => {
    if (!product.is_active) {
      showFormAlert(
        "Produk nonaktif tidak dapat diedit.",
        "Produk Tidak Aktif"
      );
      return;
    }

    closeFormAlert();
    setEditingProduct(product);

    setForm({
      sku: product.sku || "",
      name: product.name || "",
      category_id: product.category_id || "",
      purchase_price: String(product.purchase_price ?? 0),
      selling_price: String(product.selling_price ?? 0),
      minimum_stock: String(product.minimum_stock ?? 0),
      unit: product.unit || "PCS",
    });

    setModalOpen(true);
  };

  const closeModal = () => {
    if (saving) return;

    closeFormAlert();
    setModalOpen(false);
    setEditingProduct(null);
    setForm(initialForm);
  };

  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]:
        name === "sku" || name === "unit"
          ? value.toUpperCase()
          : value,
    }));
  };

  const handleNumericFocus = (event) => {
    const { name, value } = event.target;

    if (value === "0") {
      setForm((previous) => ({
        ...previous,
        [name]: "",
      }));
    }
  };

  const handleNumericChange = (event) => {
    const { name, value } = event.target;
    const limit = NUMERIC_LIMITS[name];

    if (!limit) return;

    if (value === "") {
      setForm((previous) => ({
        ...previous,
        [name]: "",
      }));
      return;
    }

    let normalized = value.replace(/^0+(?=\d)/, "");

    if (limit.integerOnly) {
      normalized = normalized.replace(/[^\d]/g, "");
    } else {
      normalized = normalized.replace(/[^\d.]/g, "");

      const firstDot = normalized.indexOf(".");

      if (firstDot !== -1) {
        normalized =
          normalized.slice(0, firstDot + 1) +
          normalized.slice(firstDot + 1).replace(/\./g, "");

        const [intPart, decPart] = normalized.split(".");

        normalized = `${intPart}.${decPart.slice(0, 2)}`;
      }
    }

    const parsed = Number(normalized);

    if (Number.isFinite(parsed) && parsed > limit.max) {
      normalized = String(limit.max);
    }

    setForm((previous) => ({
      ...previous,
      [name]: normalized,
    }));
  };

  const handleNumericBlur = (event) => {
    const { name, value } = event.target;

    if (value.trim() === "") {
      setForm((previous) => ({
        ...previous,
        [name]: "0",
      }));
    }
  };

  // Validasi sebelum mengirim data ke API.
  const validateForm = () => {
    if (!form.sku.trim()) {
      showFormAlert("SKU produk wajib diisi.");
      return false;
    }

    if (!form.name.trim()) {
      showFormAlert("Nama produk wajib diisi.");
      return false;
    }

    if (!form.category_id) {
      showFormAlert("Silakan pilih kategori produk.");
      return false;
    }

    if (!form.unit.trim()) {
      showFormAlert("Satuan produk wajib diisi.");
      return false;
    }

    if (form.sku.trim().length > 80) {
      showFormAlert("SKU tidak boleh lebih dari 80 karakter.");
      return false;
    }

    if (form.name.trim().length > 180) {
      showFormAlert("Nama produk tidak boleh lebih dari 180 karakter.");
      return false;
    }

    if (form.unit.trim().length > 30) {
      showFormAlert("Satuan produk tidak boleh lebih dari 30 karakter.");
      return false;
    }

    for (const [field, limit] of Object.entries(NUMERIC_LIMITS)) {
      const rawValue = form[field];
      const value = rawValue === "" ? NaN : Number(rawValue);

      if (
        !Number.isFinite(value) ||
        value < limit.min ||
        value > limit.max
      ) {
        showFormAlert(
          `${limit.label} harus berada di antara ${limit.min.toLocaleString("id-ID")} dan ${limit.max.toLocaleString("id-ID")}.`
        );
        return false;
      }

      if (limit.integerOnly && !Number.isInteger(value)) {
        showFormAlert(
          `${limit.label} harus berupa bilangan bulat.`
        );
        return false;
      }
    }

    return true;
  };

  // Tambah dan edit produk.
  const handleSubmit = async (event) => {
    event.preventDefault();

    closeFormAlert();

    if (!validateForm()) return;

    // Stok aktual tidak dikirim melalui CRUD produk.
    const payload = {
      sku: form.sku.trim().toUpperCase(),
      name: form.name.trim(),
      category_id: form.category_id,
      purchase_price: Number(form.purchase_price),
      selling_price: Number(form.selling_price),
      minimum_stock: Number(form.minimum_stock),
      unit: form.unit.trim().toUpperCase(),
    };

    try {
      setSaving(true);

      const wasEditing = Boolean(editingProduct);

      const url = wasEditing
        ? `/api/products/${editingProduct.id}`
        : "/api/products";

      const response = await fetch(url, {
        method: wasEditing ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        showFormAlert(
          result.message || "Gagal menyimpan produk.",
          "Produk Gagal Disimpan"
        );
        return;
      }

      setModalOpen(false);
      setEditingProduct(null);
      setForm(initialForm);

      showNotification(
        "success",
        wasEditing
          ? "Produk berhasil diperbarui."
          : "Produk berhasil ditambahkan."
      );

      if (!wasEditing && page !== 1) {
        setPage(1);
      } else {
        await fetchProducts();
      }
    } catch (error) {
      showFormAlert(
        error.message || "Terjadi kesalahan saat menyimpan produk.",
        "Terjadi Kesalahan"
      );
    } finally {
      setSaving(false);
    }
  };

  // Menonaktifkan produk.
  const handleDeactivate = async () => {
    if (!confirmProduct || deactivating) return;

    try {
      setDeactivating(true);

      const response = await fetch(
        `/api/products/${confirmProduct.id}`,
        { method: "DELETE" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        setConfirmProduct(null);

        showFormAlert(
          result.message || "Gagal menonaktifkan produk.",
          "Produk Gagal Dinonaktifkan"
        );
        return;
      }

      setConfirmProduct(null);

      showNotification(
        "success",
        "Produk berhasil dinonaktifkan."
      );

      await fetchProducts();
    } catch (error) {
      setConfirmProduct(null);

      showFormAlert(
        error.message || "Terjadi kesalahan saat menonaktifkan produk.",
        "Terjadi Kesalahan"
      );
    } finally {
      setDeactivating(false);
    }
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleCategoryChange = (value) => {
    setCategoryFilter(value);
    setPage(1);
  };

  const handleStatusChange = (value) => {
    setStatusFilter(value);
    setPage(1);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Products
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Kelola informasi produk, harga, kategori, dan persediaan barang.
          </p>
        </div>

        <button
          onClick={openAddModal}
          disabled={categories.length === 0}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 hover:cursor-pointer"
        >
          + Tambah Produk
        </button>
      </div>

      {/* Notification */}
      {notification.message && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm ${
            notification.type === "success"
              ? "border-green-200 bg-green-50 text-green-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          {notification.message}
        </div>
      )}

      {categories.length === 0 && (
        <div className="rounded-lg border border-yellow-200 bg-yellow-50 px-4 py-3 text-sm text-yellow-800">
          Belum ada kategori aktif. Tambahkan atau aktifkan kategori terlebih dahulu sebelum membuat produk.
        </div>
      )}

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Produk"
          value={statistics.total}
          description="Jumlah produk sesuai filter"
          color="blue"
        />

        <StatCard
          title="Stok Rendah"
          value={statistics.lowStock}
          description="Produk aktif di halaman ini yang mencapai batas minimum"
          color="red"
        />

        <StatCard
          title="Total Unit Stok"
          value={statistics.totalStock.toLocaleString("id-ID")}
          description="Jumlah unit pada halaman ini"
          color="green"
        />
      </div>

      {/* Product Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Produk
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Menampilkan {products.length} dari {pagination.total} produk
            </p>
          </div>

          {/* Search and Filters */}
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <input
              type="text"
              value={search}
              onChange={(event) =>
                handleSearchChange(event.target.value)
              }
              placeholder="Cari nama atau SKU..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <select
              value={categoryFilter}
              onChange={(event) =>
                handleCategoryChange(event.target.value)
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 hover:cursor-pointer"
            >
              <option value="">Semua Kategori</option>

              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(event) =>
                handleStatusChange(event.target.value)
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 hover:cursor-pointer"
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="all">Semua Status</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1150px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Produk</th>
                <th className="px-5 py-4 font-semibold">Kategori</th>
                <th className="px-5 py-4 font-semibold">Harga Beli</th>
                <th className="px-5 py-4 font-semibold">Harga Jual</th>
                <th className="px-5 py-4 font-semibold">Stok</th>
                <th className="px-5 py-4 font-semibold">Status Stok</th>
                <th className="px-5 py-4 font-semibold">Status Produk</th>
                <th className="px-5 py-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-gray-500">
                    Memuat data produk...
                  </td>
                </tr>
              ) : products.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-gray-500">
                    Tidak ada produk ditemukan.
                  </td>
                </tr>
              ) : (
                products.map((product) => {
                  const isLowStock =
                    Number(product.stock_quantity) <=
                    Number(product.minimum_stock);

                  return (
                    <tr
                      key={product.id}
                      className="transition hover:bg-gray-50"
                    >
                      <td className="px-5 py-4">
                        <p className="font-medium text-gray-900">
                          {product.name}
                        </p>
                        <p className="mt-1 text-xs text-gray-400">
                          SKU: {product.sku}
                        </p>
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {product.category_name || "-"}
                      </td>

                      <td className="px-5 py-4 text-gray-600">
                        {formatRupiah(product.purchase_price)}
                      </td>

                      <td className="px-5 py-4 font-medium text-gray-900">
                        {formatRupiah(product.selling_price)}
                      </td>

                      <td className="px-5 py-4">
                        <p className="font-medium text-gray-900">
                          {Number(product.stock_quantity).toLocaleString("id-ID")}{" "}
                          {product.unit}
                        </p>
                        <p className="mt-1 text-xs text-gray-400">
                          Minimum: {product.minimum_stock} {product.unit}
                        </p>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            isLowStock
                              ? "bg-red-100 text-red-700"
                              : "bg-green-100 text-green-700"
                          }`}
                        >
                          {isLowStock ? "Stok Rendah" : "Stok Aman"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            product.is_active
                              ? "bg-green-100 text-green-700"
                              : "bg-gray-100 text-gray-600"
                          }`}
                        >
                          {product.is_active ? "Aktif" : "Nonaktif"}
                        </span>
                      </td>

                      <td className="px-5 py-4">
                        <div className="flex justify-end gap-2">
                          {product.is_active ? (
                            <>
                              <button
                                onClick={() => openEditModal(product)}
                                className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:cursor-pointer hover:bg-gray-100"
                              >
                                Edit
                              </button>

                              <button
                                onClick={() => setConfirmProduct(product)}
                                className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:cursor-pointer hover:bg-red-100"
                              >
                                Nonaktifkan
                              </button>
                            </>
                          ) : (
                            <span className="text-xs text-gray-400">
                              Tidak ada aksi
                            </span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination */}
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
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <button
              onClick={() =>
                setPage((current) =>
                  Math.min(pagination.totalPages || 1, current + 1)
                )
              }
              disabled={
                page >= (pagination.totalPages || 1) || loading
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {/* Add / Edit Modal */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-2xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {editingProduct ? "Edit Produk" : "Tambah Produk"}
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Lengkapi informasi produk.
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="SKU" required>
                  <input
                    type="text"
                    name="sku"
                    value={form.sku}
                    onChange={handleChange}
                    maxLength={80}
                    placeholder="Contoh: PRD-001"
                    className="form-input"
                  />
                </FormField>

                <FormField label="Nama Produk" required>
                  <input
                    type="text"
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    maxLength={180}
                    placeholder="Masukkan nama produk"
                    className="form-input"
                  />
                </FormField>

                <FormField label="Kategori" required>
                  <select
                    name="category_id"
                    value={form.category_id}
                    onChange={handleChange}
                    className="form-input"
                  >
                    <option value="">Pilih kategori</option>
                    {categories.map((category) => (
                      <option key={category.id} value={category.id}>
                        {category.name}
                      </option>
                    ))}
                  </select>
                </FormField>

                <FormField label="Satuan" required>
                  <input
                    type="text"
                    name="unit"
                    value={form.unit}
                    onChange={handleChange}
                    maxLength={30}
                    placeholder="Contoh: PCS, BOX, KG"
                    className="form-input"
                  />
                </FormField>

                <FormField label="Harga Beli" required>
                  <input
                    type="number"
                    name="purchase_price"
                    value={form.purchase_price}
                    onChange={handleNumericChange}
                    onFocus={handleNumericFocus}
                    onBlur={handleNumericBlur}
                    min="0"
                    max="9999999999.99"
                    step="0.01"
                    className="form-input"
                  />
                </FormField>

                <FormField label="Harga Jual" required>
                  <input
                    type="number"
                    name="selling_price"
                    value={form.selling_price}
                    onChange={handleNumericChange}
                    onFocus={handleNumericFocus}
                    onBlur={handleNumericBlur}
                    min="0"
                    max="9999999999.99"
                    step="0.01"
                    className="form-input"
                  />
                </FormField>

                {editingProduct && (
                  <FormField label="Stok Saat Ini">
                    <input
                      type="text"
                      value={`${Number(editingProduct.stock_quantity || 0).toLocaleString("id-ID")} ${editingProduct.unit}`}
                      disabled
                      className="form-input cursor-not-allowed bg-gray-100 text-gray-500"
                    />
                    <p className="mt-1 text-xs text-gray-500">
                      Stok aktual hanya dapat berubah melalui transaksi
                      pembelian, penjualan, atau penyesuaian stok.
                    </p>
                  </FormField>
                )}

                <FormField label="Minimum Stok" required>
                  <input
                    type="number"
                    name="minimum_stock"
                    value={form.minimum_stock}
                    onChange={handleNumericChange}
                    onFocus={handleNumericFocus}
                    onBlur={handleNumericBlur}
                    min="0"
                    max="1000000"
                    step="1"
                    className="form-input"
                  />
                </FormField>
              </div>

              {!editingProduct && (
                <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-700">
                  Stok awal produk akan diatur menjadi 0. Gunakan
                  modul Opening Stock untuk mencatat persediaan awal.
                </div>
              )}

              <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Produk"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deactivation Confirmation */}
      {confirmProduct && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <span className="text-xl">!</span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              Nonaktifkan Produk?
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              Apakah Anda yakin ingin menonaktifkan produk{" "}
              <strong className="text-gray-800">
                {confirmProduct.name}
              </strong>
              ? Produk tidak akan ditampilkan sebagai produk aktif.
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmProduct(null)}
                disabled={deactivating}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                onClick={handleDeactivate}
                disabled={deactivating}
                className="rounded-lg bg-red-600 px-4 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-60"
              >
                {deactivating ? "Memproses..." : "Ya, Nonaktifkan"}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Form Alert Modal */}
      {formAlert.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <span className="text-2xl font-bold">!</span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              {formAlert.title}
            </h2>

            <p className="mt-2 whitespace-pre-line text-sm leading-6 text-gray-600">
              {formAlert.message}
            </p>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={closeFormAlert}
                className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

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
          cursor: not-allowed;
          background: #f3f4f6;
        }
      `}</style>
    </div>
  );
}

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

        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}>
          {title === "Total Produk" ? "TOTAL" : title.toUpperCase()}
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
        {required && <span className="ml-1 text-red-500">*</span>}
      </label>
      {children}
    </div>
  );
}
