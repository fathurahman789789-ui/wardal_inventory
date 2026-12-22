"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const formatDate = (value) => {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const initialForm = {
  sale_date: today(),
  customer_name: "",
  customer_phone: "",
  discount: "0",
  tax: "0",
  notes: "",
};

export default function SalesPage() {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const [form, setForm] = useState(initialForm);
  const [saleItems, setSaleItems] = useState([]);

  const [selectedSale, setSelectedSale] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null);

  const [notification, setNotification] = useState({
    type: "",
    message: "",
  });

  const showNotification = (type, message) => {
    setNotification({ type, message });

    setTimeout(() => {
      setNotification({ type: "", message: "" });
    }, 3000);
  };

  // Mengambil daftar transaksi penjualan.
  const fetchSales = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      const response = await fetch(`/api/sales?${params.toString()}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data penjualan.");
      }

      setSales(result.data || []);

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
  }, [page]);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  // Mengambil produk aktif untuk form penjualan.
  const fetchProducts = async () => {
    try {
      const response = await fetch("/api/products?limit=100", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data produk.");
      }

      setProducts(
        (result.data || []).filter((product) => product.is_active !== false)
      );
    } catch (error) {
      showNotification("error", error.message);
    }
  };

  const statistics = useMemo(() => ({
    total: pagination.total,
    draft: sales.filter((sale) => sale.status === "DRAFT").length,
    completed: sales.filter((sale) => sale.status === "COMPLETED").length,
  }), [sales, pagination.total]);

  // Menghitung subtotal seluruh item.
  const subtotal = useMemo(() => {
    return saleItems.reduce((total, item) => {
      const product = products.find((p) => p.id === item.product_id);

      if (!product) return total;

      return total + Number(product.selling_price) * Number(item.quantity || 0);
    }, 0);
  }, [saleItems, products]);

  const discount = Math.max(0, Number(form.discount) || 0);
  const tax = Math.max(0, Number(form.tax) || 0);
  const total = Math.max(0, subtotal - discount + tax);

  const openCreateModal = async () => {
    setForm(initialForm);
    setSaleItems([]);
    setCreateModalOpen(true);

    await fetchProducts();
  };

  const closeCreateModal = () => {
    if (saving) return;

    setCreateModalOpen(false);
    setForm(initialForm);
    setSaleItems([]);
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Menambahkan baris produk.
  const addSaleItem = () => {
    setSaleItems((previous) => [
      ...previous,
      {
        id: crypto.randomUUID(),
        product_id: "",
        quantity: "1",
      },
    ]);
  };

  const removeSaleItem = (itemId) => {
    setSaleItems((previous) =>
      previous.filter((item) => item.id !== itemId)
    );
  };

  const updateSaleItem = (itemId, field, value) => {
    setSaleItems((previous) =>
      previous.map((item) =>
        item.id === itemId
          ? { ...item, [field]: value }
          : item
      )
    );
  };

  const getProduct = (productId) =>
    products.find((product) => product.id === productId);

  // Membuat transaksi penjualan sebagai DRAFT.
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!form.sale_date) {
      showNotification("error", "Tanggal penjualan wajib diisi.");
      return;
    }

    if (saleItems.length === 0) {
      showNotification("error", "Tambahkan minimal satu produk.");
      return;
    }

    const selectedProductIds = saleItems.map((item) => item.product_id);

    if (selectedProductIds.some((id) => !id)) {
      showNotification("error", "Pilih produk pada seluruh baris.");
      return;
    }

    if (new Set(selectedProductIds).size !== selectedProductIds.length) {
      showNotification("error", "Produk yang sama tidak boleh ditambahkan dua kali.");
      return;
    }

    for (const item of saleItems) {
      const product = getProduct(item.product_id);
      const quantity = Number(item.quantity);

      if (!Number.isInteger(quantity) || quantity <= 0) {
        showNotification("error", "Jumlah produk harus berupa bilangan bulat positif.");
        return;
      }

      if (!product) {
        showNotification("error", "Produk tidak ditemukan.");
        return;
      }
    }

    if (!Number.isFinite(discount) || discount < 0 || discount > subtotal) {
      showNotification("error", "Diskon tidak valid atau melebihi subtotal.");
      return;
    }

    if (!Number.isFinite(tax) || tax < 0) {
      showNotification("error", "Pajak tidak valid.");
      return;
    }

    const payload = {
      sale_date: form.sale_date,
      customer_name: form.customer_name.trim(),
      customer_phone: form.customer_phone.trim(),
      discount,
      tax,
      notes: form.notes.trim(),
      items: saleItems.map((item) => ({
        product_id: item.product_id,
        quantity: Number(item.quantity),
      })),
    };

    try {
      setSaving(true);

      const response = await fetch("/api/sales", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal membuat transaksi penjualan.");
      }

      setCreateModalOpen(false);
      setForm(initialForm);
      setSaleItems([]);

      showNotification(
        "success",
        "Transaksi berhasil dibuat sebagai Draft. Stok belum dikurangi."
      );

      if (page !== 1) {
        setPage(1);
      } else {
        await fetchSales();
      }
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setSaving(false);
    }
  };

  // Mengambil detail transaksi.
  const openDetailModal = async (sale) => {
    setDetailModalOpen(true);
    setSelectedSale(null);

    try {
      setLoadingDetail(true);

      const response = await fetch(`/api/sales/${sale.id}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil detail penjualan.");
      }

      setSelectedSale(result.data);
    } catch (error) {
      showNotification("error", error.message);
      setDetailModalOpen(false);
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedSale(null);
  };

  // Mengubah status transaksi.
  const handleStatusChange = async () => {
    if (!confirmAction) return;

    try {
      setSaving(true);

      const response = await fetch(`/api/sales/${confirmAction.sale.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          status: confirmAction.status,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengubah status transaksi.");
      }

      const status = confirmAction.status;

      setConfirmAction(null);
      setDetailModalOpen(false);
      setSelectedSale(null);

      showNotification(
        "success",
        status === "COMPLETED"
          ? "Penjualan selesai. Stok produk berhasil diperbarui."
          : "Transaksi berhasil dibatalkan."
      );

      await fetchSales();
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setSaving(false);
    }
  };

  const filteredSales = useMemo(() => {
    const keyword = search.toLowerCase();

    return sales.filter((sale) => {
      const matchesSearch = [
        sale.sale_number,
        sale.customer_name,
        sale.customer_phone,
      ].some((value) => value?.toLowerCase().includes(keyword));

      const matchesStatus =
        statusFilter === "ALL" || sale.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [sales, search, statusFilter]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">Sales</h1>
          <p className="mt-1 text-sm text-gray-500">
            Kelola transaksi penjualan dan pantau status pembayaran barang.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          + Buat Penjualan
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

      {/* Statistics */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Transaksi"
          value={statistics.total}
          description="Seluruh transaksi penjualan"
          color="blue"
        />

        <StatCard
          title="Draft"
          value={statistics.draft}
          description="Transaksi belum diselesaikan"
          color="yellow"
        />

        <StatCard
          title="Selesai"
          value={statistics.completed}
          description="Transaksi selesai pada halaman ini"
          color="green"
        />
      </div>

      {/* Sales Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Penjualan
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Menampilkan {filteredSales.length} dari {pagination.total} transaksi pada hasil halaman ini.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nomor atau pelanggan..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="DRAFT">Draft</option>
              <option value="COMPLETED">Selesai</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Nomor Penjualan</th>
                <th className="px-5 py-4 font-semibold">Tanggal</th>
                <th className="px-5 py-4 font-semibold">Pelanggan</th>
                <th className="px-5 py-4 font-semibold">Jumlah Item</th>
                <th className="px-5 py-4 font-semibold">Total</th>
                <th className="px-5 py-4 font-semibold">Status</th>
                <th className="px-5 py-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan="7" className="px-5 py-12 text-center text-gray-500">
                    Memuat transaksi penjualan...
                  </td>
                </tr>
              ) : filteredSales.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-12 text-center text-gray-500">
                    Tidak ada transaksi ditemukan.
                  </td>
                </tr>
              ) : (
                filteredSales.map((sale) => (
                  <tr key={sale.id} className="transition hover:bg-gray-50">
                    <td className="px-5 py-4 font-medium text-gray-900">
                      {sale.sale_number}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(sale.sale_date)}
                    </td>

                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">
                        {sale.customer_name || "Pelanggan Umum"}
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        {sale.customer_phone || "-"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {sale.total_items ?? "-"} produk
                      <p className="mt-1 text-xs text-gray-400">
                        {sale.total_quantity ?? "-"} unit
                      </p>
                    </td>

                    <td className="px-5 py-4 font-medium text-gray-900">
                      {formatRupiah(sale.total)}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={sale.status} />
                    </td>

                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => openDetailModal(sale)}
                        className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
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

        {/* Pagination */}
        <div className="flex flex-col gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            Halaman {pagination.page || page} dari {pagination.totalPages || 1}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              Sebelumnya
            </button>

            <button
              onClick={() =>
                setPage((current) =>
                  Math.min(pagination.totalPages || 1, current + 1)
                )
              }
              disabled={page >= (pagination.totalPages || 1) || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create Sale Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-4xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Buat Penjualan
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Transaksi akan disimpan sebagai Draft terlebih dahulu.
                </p>
              </div>

              <button
                onClick={closeCreateModal}
                disabled={saving}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-5 p-6">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Tanggal Penjualan" required>
                  <input
                    type="date"
                    name="sale_date"
                    value={form.sale_date}
                    onChange={handleFormChange}
                    required
                    className="form-input"
                  />
                </FormField>

                <FormField label="Nama Pelanggan">
                  <input
                    type="text"
                    name="customer_name"
                    value={form.customer_name}
                    onChange={handleFormChange}
                    placeholder="Contoh: Budi"
                    className="form-input"
                  />
                </FormField>

                <FormField label="Nomor Telepon">
                  <input
                    type="text"
                    name="customer_phone"
                    value={form.customer_phone}
                    onChange={handleFormChange}
                    placeholder="Nomor telepon pelanggan"
                    className="form-input"
                  />
                </FormField>
              </div>

              {/* Sale Items */}
              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="font-semibold text-gray-900">
                    Produk yang Dijual
                  </h3>

                  <button
                    type="button"
                    onClick={addSaleItem}
                    className="rounded-lg bg-blue-50 px-3 py-2 text-xs font-medium text-blue-600 hover:bg-blue-100"
                  >
                    + Tambah Produk
                  </button>
                </div>

                {saleItems.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-gray-300 p-8 text-center">
                    <p className="text-sm text-gray-500">
                      Belum ada produk yang ditambahkan.
                    </p>
                    <button
                      type="button"
                      onClick={addSaleItem}
                      className="mt-2 text-sm font-medium text-blue-600 hover:underline"
                    >
                      Tambahkan produk sekarang
                    </button>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {saleItems.map((item) => {
                      const product = getProduct(item.product_id);

                      return (
                        <div
                          key={item.id}
                          className="grid grid-cols-1 gap-3 rounded-lg border border-gray-200 p-3 sm:grid-cols-[1fr_110px_140px_40px] sm:items-end"
                        >
                          <FormField label="Produk">
                            <select
                              value={item.product_id}
                              onChange={(event) =>
                                updateSaleItem(
                                  item.id,
                                  "product_id",
                                  event.target.value
                                )
                              }
                              required
                              className="form-input"
                            >
                              <option value="">Pilih produk</option>
                              {products
                                .filter(
                                  (productOption) =>
                                    !saleItems.some(
                                      (other) =>
                                        other.product_id === productOption.id &&
                                        other.id !== item.id
                                    )
                                )
                                .map((productOption) => (
                                  <option
                                    key={productOption.id}
                                    value={productOption.id}
                                  >
                                    {productOption.name} ({productOption.sku})
                                  </option>
                                ))}
                            </select>

                            {product && (
                              <p className="mt-1 text-xs text-gray-500">
                                Stok tersedia: {product.stock_quantity} {product.unit}
                              </p>
                            )}
                          </FormField>

                          <FormField label="Jumlah">
                            <input
                              type="number"
                              min="1"
                              step="1"
                              value={item.quantity}
                              onChange={(event) =>
                                updateSaleItem(
                                  item.id,
                                  "quantity",
                                  event.target.value
                                )
                              }
                              required
                              className="form-input"
                            />
                          </FormField>

                          <FormField label="Subtotal">
                            <div className="rounded-lg bg-gray-50 px-3 py-2.5 text-sm font-medium text-gray-900">
                              {formatRupiah(
                                Number(product?.selling_price || 0) *
                                  Number(item.quantity || 0)
                              )}
                            </div>
                          </FormField>

                          <button
                            type="button"
                            onClick={() => removeSaleItem(item.id)}
                            title="Hapus produk"
                            className="mb-1 flex h-9 w-9 items-center justify-center rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                          >
                            &times;
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Discount and Tax */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <FormField label="Diskon (Rp)">
                  <input
                    type="number"
                    name="discount"
                    min="0"
                    step="1"
                    value={form.discount}
                    onChange={handleFormChange}
                    className="form-input"
                  />
                </FormField>

                <FormField label="Pajak (Rp)">
                  <input
                    type="number"
                    name="tax"
                    min="0"
                    step="1"
                    value={form.tax}
                    onChange={handleFormChange}
                    className="form-input"
                  />
                </FormField>
              </div>

              <FormField label="Catatan">
                <textarea
                  name="notes"
                  value={form.notes}
                  onChange={handleFormChange}
                  rows="2"
                  placeholder="Catatan tambahan..."
                  className="form-input resize-none"
                />
              </FormField>

              {/* Total */}
              <div className="rounded-lg border border-blue-100 bg-blue-50 p-4">
                <div className="space-y-2 text-sm">
                  <div className="flex justify-between text-blue-900">
                    <span>Subtotal</span>
                    <span>{formatRupiah(subtotal)}</span>
                  </div>

                  <div className="flex justify-between text-blue-900">
                    <span>Diskon</span>
                    <span>- {formatRupiah(discount)}</span>
                  </div>

                  <div className="flex justify-between text-blue-900">
                    <span>Pajak</span>
                    <span>+ {formatRupiah(tax)}</span>
                  </div>

                  <div className="flex justify-between border-t border-blue-200 pt-3 text-base font-bold text-blue-900">
                    <span>Total Penjualan</span>
                    <span>{formatRupiah(total)}</span>
                  </div>
                </div>
              </div>

              <p className="text-xs leading-5 text-gray-500">
                Menyimpan transaksi sebagai Draft belum mengurangi stok produk.
                Stok baru berkurang setelah transaksi diselesaikan.
              </p>

              <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={closeCreateModal}
                  disabled={saving}
                  className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={saving || products.length === 0}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Draft"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Sale Detail Modal */}
      {detailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Detail Penjualan
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Informasi lengkap transaksi penjualan.
                </p>
              </div>

              <button
                onClick={closeDetailModal}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            {loadingDetail ? (
              <div className="p-12 text-center text-sm text-gray-500">
                Memuat detail penjualan...
              </div>
            ) : selectedSale ? (
              <div className="space-y-5 p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DetailField
                    label="Nomor Penjualan"
                    value={selectedSale.sale_number}
                  />
                  <DetailField
                    label="Tanggal Penjualan"
                    value={formatDate(selectedSale.sale_date)}
                  />
                  <DetailField
                    label="Pelanggan"
                    value={selectedSale.customer_name || "Pelanggan Umum"}
                  />
                  <DetailField
                    label="Nomor Telepon"
                    value={selectedSale.customer_phone}
                  />
                  <DetailField
                    label="Dibuat Oleh"
                    value={selectedSale.created_by_name}
                  />
                  <div>
                    <p className="text-xs text-gray-500">Status</p>
                    <div className="mt-1">
                      <StatusBadge status={selectedSale.status} />
                    </div>
                  </div>
                </div>

                <div>
                  <h3 className="mb-3 font-semibold text-gray-900">
                    Detail Produk
                  </h3>

                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-gray-50 text-xs text-gray-500">
                        <tr>
                          <th className="px-4 py-3">Produk</th>
                          <th className="px-4 py-3">SKU</th>
                          <th className="px-4 py-3">Jumlah</th>
                          <th className="px-4 py-3">Harga</th>
                          <th className="px-4 py-3">Subtotal</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {(selectedSale.items || []).map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {item.product_name}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.sku || "-"}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.quantity} {item.unit}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {formatRupiah(item.unit_price)}
                            </td>
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {formatRupiah(item.subtotal)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="ml-auto max-w-sm space-y-2 rounded-lg bg-gray-50 p-4 text-sm">
                  <SummaryRow
                    label="Subtotal"
                    value={formatRupiah(selectedSale.subtotal)}
                  />
                  <SummaryRow
                    label="Diskon"
                    value={`- ${formatRupiah(selectedSale.discount)}`}
                  />
                  <SummaryRow
                    label="Pajak"
                    value={`+ ${formatRupiah(selectedSale.tax)}`}
                  />
                  <div className="flex justify-between border-t border-gray-200 pt-3 text-base font-bold text-gray-900">
                    <span>Total</span>
                    <span>{formatRupiah(selectedSale.total)}</span>
                  </div>
                </div>

                <div className="rounded-lg bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Catatan</p>
                  <p className="mt-1 text-sm text-gray-800">
                    {selectedSale.notes || "Tidak ada catatan."}
                  </p>
                </div>

                {selectedSale.status === "DRAFT" && (
                  <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-4">
                    <p className="text-sm font-medium text-yellow-800">
                      Transaksi masih berupa Draft.
                    </p>
                    <p className="mt-1 text-xs leading-5 text-yellow-700">
                      Pastikan jumlah barang dan stok sudah sesuai sebelum
                      menyelesaikan transaksi. Setelah selesai, stok akan
                      dikurangi dan transaksi tidak dapat diedit.
                    </p>
                  </div>
                )}

                <div className="flex flex-col justify-between gap-3 border-t border-gray-100 pt-4 sm:flex-row">
                  <button
                    onClick={closeDetailModal}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    Tutup
                  </button>

                  {selectedSale.status === "DRAFT" && (
                    <div className="flex flex-col gap-2 sm:flex-row">
                      <button
                        onClick={() =>
                          setConfirmAction({
                            sale: selectedSale,
                            status: "CANCELLED",
                          })
                        }
                        className="rounded-lg bg-red-50 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-100"
                      >
                        Batalkan Transaksi
                      </button>

                      <button
                        onClick={() =>
                          setConfirmAction({
                            sale: selectedSale,
                            status: "COMPLETED",
                          })
                        }
                        className="rounded-lg bg-green-600 px-4 py-2 text-sm font-medium text-white hover:bg-green-700"
                      >
                        Selesaikan Penjualan
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ) : null}
          </div>
        </div>
      )}

      {/* Status Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div
              className={`mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
                confirmAction.status === "COMPLETED"
                  ? "bg-green-100 text-green-600"
                  : "bg-red-100 text-red-600"
              }`}
            >
              <span className="text-xl">
                {confirmAction.status === "COMPLETED" ? "✓" : "!"}
              </span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              {confirmAction.status === "COMPLETED"
                ? "Selesaikan Penjualan?"
                : "Batalkan Penjualan?"}
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              {confirmAction.status === "COMPLETED"
                ? "Setelah transaksi diselesaikan, stok produk akan dikurangi. Pastikan stok mencukupi dan data penjualan sudah benar."
                : "Transaksi Draft ini akan dibatalkan. Stok tidak akan berubah."}
            </p>

            <p className="mt-2 text-sm font-semibold text-gray-800">
              {confirmAction.sale.sale_number}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmAction(null)}
                disabled={saving}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Kembali
              </button>

              <button
                onClick={handleStatusChange}
                disabled={saving}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-50 ${
                  confirmAction.status === "COMPLETED"
                    ? "bg-green-600 hover:bg-green-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {saving
                  ? "Memproses..."
                  : confirmAction.status === "COMPLETED"
                    ? "Ya, Selesaikan"
                    : "Ya, Batalkan"}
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
      `}</style>
    </div>
  );
}

function StatCard({ title, value, description, color }) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    yellow: "bg-yellow-50 text-yellow-700",
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-500">{title}</p>
        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}>
          {title.toUpperCase()}
        </span>
      </div>

      <p className="mt-3 text-2xl font-bold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
    </div>
  );
}

function StatusBadge({ status }) {
  const styles = {
    DRAFT: "bg-yellow-100 text-yellow-700",
    COMPLETED: "bg-green-100 text-green-700",
    CANCELLED: "bg-red-100 text-red-700",
  };

  const labels = {
    DRAFT: "Draft",
    COMPLETED: "Selesai",
    CANCELLED: "Dibatalkan",
  };

  return (
    <span
      className={`rounded-full px-2.5 py-1 text-xs font-medium ${
        styles[status] || "bg-gray-100 text-gray-700"
      }`}
    >
      {labels[status] || status}
    </span>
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

function DetailField({ label, value }) {
  return (
    <div>
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-gray-900">
        {value || "-"}
      </p>
    </div>
  );
}

function SummaryRow({ label, value }) {
  return (
    <div className="flex justify-between gap-4 text-gray-600">
      <span>{label}</span>
      <span className="font-medium text-gray-900">{value}</span>
    </div>
  );
}
