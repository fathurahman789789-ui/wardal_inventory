"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { todayLocal } from "@/lib/date";

// Fungsi, bukan konstanta, agar tanggal dihitung ulang setiap form dibuka.
const createInitialForm = () => ({
  sale_date: todayLocal(),
  customer_name: "",
  customer_phone: "",
  discount: "0",
  tax: "0",
  notes: "",
});

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const formatDate = (value) => {
  if (!value) return "-";

  return new Date(`${String(value).slice(0, 10)}T00:00:00`).toLocaleDateString(
    "id-ID",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    }
  );
};

const statusStyle = {
  COMPLETED: "bg-green-100 text-green-700",
  CANCELLED: "bg-red-100 text-red-700",
};

export default function SalesPage() {
  const [sales, setSales] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [saving, setSaving] = useState(false);
  const [processingId, setProcessingId] = useState(null);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [page, setPage] = useState(1);

  const [stockAlert, setStockAlert] = useState({
    open: false,
    message: "",
  });

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);
  const [confirmAction, setConfirmAction] = useState(null);

  const [selectedSale, setSelectedSale] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [form, setForm] = useState(createInitialForm);
  const [cart, setCart] = useState([]);
  const [selectedProductId, setSelectedProductId] = useState("");
  const [productQuantity, setProductQuantity] = useState("1");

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

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (statusFilter) {
        params.set("status", statusFilter);
      }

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
  }, [page, search, statusFilter]);

  useEffect(() => {
    fetchSales();
  }, [fetchSales]);

  // Mengambil produk aktif untuk pilihan penjualan.
  const fetchProducts = useCallback(async () => {
    try {
      setLoadingProducts(true);

      const params = new URLSearchParams({
        page: "1",
        limit: "100",
        status: "active",
      });

      const response = await fetch(`/api/products?${params.toString()}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil produk.");
      }

      setProducts(
        (result.data || []).filter((product) => product.is_active)
      );
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  // Mengambil detail transaksi.
  const fetchSaleDetail = async (saleId) => {
    try {
      setLoadingDetail(true);
      setDetailModalOpen(true);
      setSelectedSale(null);

      const response = await fetch(`/api/sales/${saleId}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil detail penjualan.");
      }

      setSelectedSale(result.data);
    } catch (error) {
      setDetailModalOpen(false);
      showNotification("error", error.message);
    } finally {
      setLoadingDetail(false);
    }
  };

  const statistics = useMemo(() => {
    return {
      total: pagination.total,

      completed: sales.filter(
        (sale) => sale.status === "COMPLETED"
      ).length,

      draft: sales.filter(
        (sale) => sale.status === "DRAFT"
      ).length,

      revenue: sales
        .filter((sale) => sale.status === "COMPLETED")
        .reduce((total, sale) => total + Number(sale.total || 0), 0),
    };
  }, [sales, pagination.total]);

  // Membuka modal transaksi baru.
  const openCreateModal = async () => {
    setForm(createInitialForm());
    setCart([]);
    setSelectedProductId("");
    setProductQuantity("1");

    setCreateModalOpen(true);

    await fetchProducts();
  };

  const closeCreateModal = () => {
    if (saving) return;

    setCreateModalOpen(false);
    setForm(createInitialForm());
    setCart([]);
    setSelectedProductId("");
    setProductQuantity("1");
  };

  const handleFormChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Produk yang sedang dipilih.
  const selectedProduct = products.find(
    (product) => product.id === selectedProductId
  );

  // Menambahkan produk ke keranjang.
  const handleAddProduct = () => {
    if (!selectedProduct) {
      showNotification("error", "Pilih produk terlebih dahulu.");
      return;
    }

    const quantity = Number(productQuantity);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      showNotification(
        "error",
        "Jumlah produk harus berupa bilangan bulat positif."
      );
      return;
    }

    const currentItem = cart.find(
      (item) => item.product_id === selectedProduct.id
    );

    // Jumlah yang sudah ada di keranjang ditambah jumlah yang akan ditambahkan.
    const currentQuantity = Number(currentItem?.quantity || 0);
    const requestedQuantity = currentQuantity + quantity;
    const availableStock = Number(selectedProduct.stock_quantity);

    // Periksa apakah jumlah yang diminta melebihi stok.
    if (requestedQuantity > availableStock) {
      setStockAlert({
        open: true,
        message: `Stok ${selectedProduct.name} tidak mencukupi. Kamu ingin menambahkan ${requestedQuantity} ${selectedProduct.unit}, sedangkan stok yang tersedia hanya ${availableStock} ${selectedProduct.unit}.`,
      });

      return;
    }

    if (currentItem) {
      setCart((previous) =>
        previous.map((item) =>
          item.product_id === selectedProduct.id
            ? { ...item, quantity: requestedQuantity }
            : item
        )
      );
    } else {
      setCart((previous) => [
        ...previous,
        {
          product_id: selectedProduct.id,
          sku: selectedProduct.sku,
          product_name: selectedProduct.name,
          unit: selectedProduct.unit,
          selling_price: Number(selectedProduct.selling_price),
          stock_quantity: availableStock,
          quantity,
        },
      ]);
    }

    setSelectedProductId("");
    setProductQuantity("1");
  };

  // Mengubah jumlah produk di keranjang.
  const handleCartQuantity = (productId, value) => {
    const quantity = Number(value);

    if (!Number.isInteger(quantity) || quantity <= 0) {
      return;
    }

    setCart((previous) =>
      previous.map((item) => {
        if (item.product_id !== productId) return item;

        if (quantity > item.stock_quantity) {
          showNotification(
            "error",
            `Stok hanya tersedia ${item.stock_quantity} ${item.unit}.`
          );

          return item;
        }

        return { ...item, quantity };
      })
    );
  };

  const handleRemoveItem = (productId) => {
    setCart((previous) =>
      previous.filter((item) => item.product_id !== productId)
    );
  };

  // Perhitungan transaksi.
  const subtotal = useMemo(
    () =>
      cart.reduce(
        (total, item) =>
          total + Number(item.selling_price) * Number(item.quantity),
        0
      ),
    [cart]
  );

  const discount = Number(form.discount) || 0;
  const tax = Number(form.tax) || 0;
  const total = Math.max(0, subtotal - discount + tax);

  // Menyimpan transaksi sebagai DRAFT.
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (cart.length === 0) {
      showNotification("error", "Tambahkan minimal satu produk.");
      return;
    }

    if (discount < 0 || tax < 0 || discount > subtotal) {
      showNotification(
        "error",
        "Diskon dan pajak tidak valid. Diskon tidak boleh melebihi subtotal."
      );
      return;
    }

    if (form.customer_name.trim().length > 150) {
      showNotification("error", "Nama pelanggan maksimal 150 karakter.");
      return;
    }

    if (form.customer_phone.trim().length > 30) {
      showNotification("error", "Nomor telepon maksimal 30 karakter.");
      return;
    }

    const payload = {
      sale_date: form.sale_date,
      customer_name: form.customer_name.trim() || null,
      customer_phone: form.customer_phone.trim() || null,
      discount,
      tax,
      notes: form.notes.trim() || null,
      items: cart.map((item) => ({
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
      setForm(createInitialForm());
      setCart([]);

      showNotification(
        "success",
        "Transaksi penjualan berhasil dibuat sebagai DRAFT."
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

  // Menyelesaikan atau membatalkan transaksi.
  const handleStatusAction = async () => {
    if (!confirmAction || processingId) return;

    const { sale, status } = confirmAction;

    try {
      setProcessingId(sale.id);

      const response = await fetch(`/api/sales/${sale.id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ status }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal memperbarui status penjualan."
        );
      }

      setConfirmAction(null);

      showNotification(
        "success",
        status === "COMPLETED"
          ? "Penjualan berhasil diselesaikan. Stok produk telah diperbarui."
          : "Transaksi penjualan berhasil dibatalkan."
      );

      if (detailModalOpen && selectedSale?.id === sale.id) {
        await fetchSaleDetail(sale.id);
      }

      await fetchSales();
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setProcessingId(null);
    }
  };

  // Menghapus transaksi DRAFT.
  const handleDelete = async (sale) => {
    if (!window.confirm(`Hapus transaksi ${sale.sale_number}?`)) {
      return;
    }

    try {
      setProcessingId(sale.id);

      const response = await fetch(`/api/sales/${sale.id}`, {
        method: "DELETE",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal menghapus transaksi.");
      }

      showNotification("success", "Transaksi DRAFT berhasil dihapus.");

      if (detailModalOpen && selectedSale?.id === sale.id) {
        setDetailModalOpen(false);
        setSelectedSale(null);
      }

      await fetchSales();
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setProcessingId(null);
    }
  };

  const handleSearchChange = (value) => {
    setSearch(value);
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
            Sales
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Kelola transaksi penjualan dan riwayat penjualan produk.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 hover:cursor-pointer"
        >
          + Transaksi Baru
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Transaksi"
          value={statistics.total}
          description="Jumlah transaksi sesuai filter"
          color="blue"
        />

        <StatCard
          title="Selesai"
          value={statistics.completed}
          description="Transaksi pada halaman ini"
          color="green"
        />

        <StatCard
          title="Draft"
          value={statistics.draft}
          description="Transaksi belum diselesaikan"
          color="yellow"
        />

        <StatCard
          title="Total Penjualan"
          value={formatRupiah(statistics.revenue)}
          description="Total transaksi selesai pada halaman ini"
          color="purple"
        />
      </div>

      {/* Sales Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Penjualan
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Menampilkan {sales.length} dari {pagination.total} transaksi
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={search}
              onChange={(event) => handleSearchChange(event.target.value)}
              placeholder="Cari nomor transaksi atau pelanggan..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <select
              value={statusFilter}
              onChange={(event) => handleStatusChange(event.target.value)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="">Semua Status</option>
              <option value="DRAFT">Draft</option>
              <option value="COMPLETED">Selesai</option>
              <option value="CANCELLED">Dibatalkan</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[1050px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Nomor Transaksi</th>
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
                    Memuat data penjualan...
                  </td>
                </tr>
              ) : sales.length === 0 ? (
                <tr>
                  <td colSpan="7" className="px-5 py-12 text-center text-gray-500">
                    Tidak ada transaksi ditemukan.
                  </td>
                </tr>
              ) : (
                sales.map((sale) => (
                  <tr key={sale.id} className="transition hover:bg-gray-50">
                    <td className="px-5 py-4">
                      <p className="font-semibold text-gray-900">
                        {sale.sale_number}
                      </p>
                      <p className="mt-1 text-xs text-gray-400">
                        {sale.created_by_name || "-"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(sale.sale_date)}
                    </td>

                    <td className="px-5 py-4 text-gray-700">
                      {sale.customer_name || "Pelanggan Umum"}
                      {sale.customer_phone && (
                        <p className="mt-1 text-xs text-gray-400">
                          {sale.customer_phone}
                        </p>
                      )}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {Number(sale.total_items || 0)} produk
                      <p className="mt-1 text-xs text-gray-400">
                        {Number(sale.total_quantity || 0)} unit
                      </p>
                    </td>

                    <td className="px-5 py-4 font-semibold text-gray-900">
                      {formatRupiah(sale.total)}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          statusStyle[sale.status] ||
                          "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {sale.status}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => fetchSaleDetail(sale.id)}
                          className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 hover:cursor-pointer"
                        >
                          Detail
                        </button>

                        {sale.status === "DRAFT" && (
                          <>
                            <button
                              onClick={() =>
                                setConfirmAction({
                                  sale,
                                  status: "COMPLETED",
                                })
                              }
                              className="rounded-lg bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 hover:bg-green-100 hover:cursor-pointer"
                            >
                              Selesaikan
                            </button>

                            <button
                              onClick={() => handleDelete(sale)}
                              disabled={processingId === sale.id}
                              className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100 disabled:opacity-50 hover:cursor-pointer"
                            >
                              Hapus
                            </button>
                          </>
                        )}
                      </div>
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
              disabled={page >= (pagination.totalPages || 1) || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create Sale Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-5xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Transaksi Penjualan Baru
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Tambahkan produk dan lengkapi informasi transaksi.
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

            <form onSubmit={handleSubmit} className="space-y-6 p-6">
              {/* Customer Information */}
              <div>
                <h3 className="mb-3 text-sm font-semibold text-gray-800">
                  Informasi Transaksi
                </h3>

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
                      maxLength={150}
                      placeholder="Pelanggan umum"
                      className="form-input"
                    />
                  </FormField>

                  <FormField label="Nomor Telepon">
                    <input
                      type="text"
                      name="customer_phone"
                      value={form.customer_phone}
                      onChange={handleFormChange}
                      maxLength={30}
                      placeholder="08xxxxxxxxxx"
                      className="form-input"
                    />
                  </FormField>

                  <FormField label="Catatan">
                    <input
                      type="text"
                      name="notes"
                      value={form.notes}
                      onChange={handleFormChange}
                      placeholder="Catatan transaksi..."
                      className="form-input"
                    />
                  </FormField>
                </div>
              </div>

              {/* Product Selection */}
              <div>
                <h3 className="mb-3 text-sm font-semibold text-gray-800">
                  Tambahkan Produk
                </h3>

                {loadingProducts ? (
                  <p className="text-sm text-gray-500">
                    Memuat produk...
                  </p>
                ) : products.length === 0 ? (
                  <div className="rounded-lg border border-yellow-200 bg-yellow-50 p-3 text-sm text-yellow-800">
                    Belum ada produk aktif.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-[1fr_130px_auto]">
                    <select
                      value={selectedProductId}
                      onChange={(event) =>
                        setSelectedProductId(event.target.value)
                      }
                      className="form-input"
                    >
                      <option value="">Pilih produk...</option>

                      {products.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.name} ({product.sku}) - Stok:{" "}
                          {product.stock_quantity}
                        </option>
                      ))}
                    </select>

                    <input
                      type="number"
                      min="1"
                      step="1"
                      value={productQuantity}
                      onChange={(event) =>
                        setProductQuantity(event.target.value)
                      }
                      className="form-input"
                      placeholder="Jumlah"
                    />

                    <button
                      type="button"
                      onClick={handleAddProduct}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700"
                    >
                      + Tambahkan
                    </button>
                  </div>
                )}
              </div>

              {/* Cart */}
              <div>
                <h3 className="mb-3 text-sm font-semibold text-gray-800">
                  Keranjang Penjualan
                </h3>

                <div className="overflow-x-auto rounded-lg border border-gray-200">
                  <table className="w-full min-w-[700px] text-left text-sm">
                    <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                      <tr>
                        <th className="px-4 py-3">Produk</th>
                        <th className="px-4 py-3">Harga</th>
                        <th className="px-4 py-3">Jumlah</th>
                        <th className="px-4 py-3">Subtotal</th>
                        <th className="px-4 py-3 text-right">Aksi</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-gray-100">
                      {cart.length === 0 ? (
                        <tr>
                          <td
                            colSpan="5"
                            className="px-4 py-8 text-center text-gray-500"
                          >
                            Keranjang masih kosong.
                          </td>
                        </tr>
                      ) : (
                        cart.map((item) => (
                          <tr key={item.product_id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-gray-900">
                                {item.product_name}
                              </p>
                              <p className="text-xs text-gray-400">
                                {item.sku}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-gray-600">
                              {formatRupiah(item.selling_price)}
                            </td>

                            <td className="px-4 py-3">
                              <input
                                type="number"
                                min="1"
                                max={item.stock_quantity}
                                step="1"
                                value={item.quantity}
                                onChange={(event) =>
                                  handleCartQuantity(
                                    item.product_id,
                                    event.target.value
                                  )
                                }
                                className="w-24 rounded-lg border border-gray-300 px-2 py-1.5 outline-none focus:border-blue-500"
                              />

                              <p className="mt-1 text-xs text-gray-400">
                                Stok: {item.stock_quantity} {item.unit}
                              </p>
                            </td>

                            <td className="px-4 py-3 font-medium text-gray-900">
                              {formatRupiah(
                                item.selling_price * item.quantity
                              )}
                            </td>

                            <td className="px-4 py-3 text-right">
                              <button
                                type="button"
                                onClick={() =>
                                  handleRemoveItem(item.product_id)
                                }
                                className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-100"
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

              {/* Transaction Calculation */}
              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <div className="space-y-3">
                  <FormField label="Diskon (Rp)">
                    <input
                      type="number"
                      name="discount"
                      min="0"
                      max={subtotal}
                      step="0.01"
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
                      step="0.01"
                      value={form.tax}
                      onChange={handleFormChange}
                      className="form-input"
                    />
                  </FormField>
                </div>

                <div className="space-y-3 rounded-xl bg-gray-50 p-5">
                  <SummaryRow label="Subtotal" value={formatRupiah(subtotal)} />
                  <SummaryRow label="Diskon" value={`- ${formatRupiah(discount)}`} />
                  <SummaryRow label="Pajak" value={`+ ${formatRupiah(tax)}`} />

                  <div className="border-t border-gray-200 pt-3">
                    <SummaryRow
                      label="Total Pembayaran"
                      value={formatRupiah(total)}
                      strong
                    />
                  </div>
                </div>
              </div>

              <div className="rounded-lg border border-blue-100 bg-blue-50 p-3 text-xs leading-5 text-blue-700">
                Transaksi akan disimpan sebagai DRAFT. Stok produk belum
                berkurang sampai transaksi diselesaikan.
              </div>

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
                  disabled={saving || cart.length === 0}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving ? "Menyimpan..." : "Simpan Transaksi"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Alert Modal */}
      {stockAlert.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            {/* Icon */}
            <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-red-100">
              <svg
                xmlns="http://www.w3.org/2000/svg"
                className="h-7 w-7 text-red-600"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                strokeWidth={2}
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v4m0 4h.01M10.3 3.86L1.82 18a2 2 0 001.7 3h16.96a2 2 0 001.7-3L13.7 3.86a2 2 0 00-3.4 0z"
                />
              </svg>
            </div>

            {/* Message */}
            <h2 className="text-lg font-semibold text-gray-900">
              Stok Tidak Mencukupi
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-600">
              {stockAlert.message}
            </p>

            {/* Button */}
            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() =>
                  setStockAlert({
                    open: false,
                    message: "",
                  })
                }
                className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detail Modal */}
      {detailModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-4xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Detail Penjualan
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Informasi lengkap transaksi.
                </p>
              </div>

              <button
                onClick={() => {
                  setDetailModalOpen(false);
                  setSelectedSale(null);
                }}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            {loadingDetail ? (
              <div className="p-12 text-center text-sm text-gray-500">
                Memuat detail transaksi...
              </div>
            ) : selectedSale ? (
              <div className="space-y-6 p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <DetailField
                    label="Nomor Transaksi"
                    value={selectedSale.sale_number}
                  />

                  <DetailField
                    label="Tanggal"
                    value={formatDate(selectedSale.sale_date)}
                  />

                  <DetailField
                    label="Pelanggan"
                    value={selectedSale.customer_name || "Pelanggan Umum"}
                  />

                  <DetailField
                    label="Nomor Telepon"
                    value={selectedSale.customer_phone || "-"}
                  />

                  <DetailField
                    label="Dibuat Oleh"
                    value={selectedSale.created_by_name || "-"}
                  />

                  <DetailField
                    label="Status"
                    value={selectedSale.status}
                  />
                </div>

                <div>
                  <h3 className="mb-3 text-sm font-semibold text-gray-800">
                    Produk yang Dijual
                  </h3>

                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full min-w-[650px] text-left text-sm">
                      <thead className="bg-gray-50 text-xs uppercase text-gray-500">
                        <tr>
                          <th className="px-4 py-3">Produk</th>
                          <th className="px-4 py-3">Harga Jual</th>
                          <th className="px-4 py-3">Jumlah</th>
                          <th className="px-4 py-3">Subtotal</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {(selectedSale.items || []).map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-gray-900">
                                {item.product_name}
                              </p>
                              <p className="text-xs text-gray-400">
                                {item.sku}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-gray-600">
                              {formatRupiah(item.unit_price)}
                            </td>

                            <td className="px-4 py-3 text-gray-600">
                              {item.quantity} {item.unit}
                            </td>

                            <td className="px-4 py-3 font-medium text-gray-900">
                              {formatRupiah(item.subtotal)}
                            </td>
                          </tr>
                        ))}

                        {(!selectedSale.items ||
                          selectedSale.items.length === 0) && (
                          <tr>
                            <td
                              colSpan="4"
                              className="px-4 py-8 text-center text-gray-500"
                            >
                              Tidak ada item transaksi.
                            </td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="flex justify-end">
                  <div className="w-full max-w-sm space-y-3 rounded-xl bg-gray-50 p-5">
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

                    <div className="border-t border-gray-200 pt-3">
                      <SummaryRow
                        label="Total"
                        value={formatRupiah(selectedSale.total)}
                        strong
                      />
                    </div>
                  </div>
                </div>

                {selectedSale.notes && (
                  <div>
                    <p className="text-xs font-medium text-gray-500">
                      Catatan
                    </p>
                    <p className="mt-1 text-sm text-gray-800">
                      {selectedSale.notes}
                    </p>
                  </div>
                )}

                {selectedSale.status === "DRAFT" && (
                  <div className="flex flex-wrap justify-end gap-3 border-t border-gray-100 pt-4">
                    <button
                      onClick={() => handleDelete(selectedSale)}
                      disabled={processingId === selectedSale.id}
                      className="rounded-lg border border-red-200 px-4 py-2 text-sm font-medium text-red-600 hover:bg-red-50 disabled:opacity-50"
                    >
                      Hapus Draft
                    </button>

                    <button
                      onClick={() =>
                        setConfirmAction({
                          sale: selectedSale,
                          status: "CANCELLED",
                        })
                      }
                      className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                    >
                      Batalkan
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
            ) : null}
          </div>
        </div>
      )}

      {/* Confirmation Modal */}
      {confirmAction && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-semibold text-gray-900">
              {confirmAction.status === "COMPLETED"
                ? "Selesaikan Penjualan?"
                : "Batalkan Penjualan?"}
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              {confirmAction.status === "COMPLETED"
                ? "Transaksi akan diselesaikan dan stok produk akan dikurangi sesuai jumlah penjualan."
                : "Transaksi akan ditandai sebagai CANCELLED dan tidak akan mengurangi stok."}
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmAction(null)}
                disabled={Boolean(processingId)}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Kembali
              </button>

              <button
                onClick={handleStatusAction}
                disabled={Boolean(processingId)}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                  confirmAction.status === "COMPLETED"
                    ? "bg-green-600 hover:bg-green-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {processingId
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
    yellow: "bg-yellow-50 text-yellow-700",
    purple: "bg-purple-50 text-purple-600",
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-500">{title}</p>

        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}
        >
          {title.toUpperCase()}
        </span>
      </div>

      <p className="mt-3 text-2xl font-bold text-gray-900">{value}</p>

      <p className="mt-1 text-xs text-gray-500">{description}</p>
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

function DetailField({ label, value }) {
  return (
    <div>
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-gray-900">{value || "-"}</p>
    </div>
  );
}

function SummaryRow({ label, value, strong = false }) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span
        className={`text-sm ${
          strong ? "font-semibold text-gray-900" : "text-gray-500"
        }`}
      >
        {label}
      </span>

      <span
        className={`text-sm ${
          strong ? "text-lg font-bold text-gray-900" : "font-medium text-gray-700"
        }`}
      >
        {value}
      </span>
    </div>
  );
}
