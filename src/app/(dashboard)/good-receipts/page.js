
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const today = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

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

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

export default function GoodReceiptsPage() {
  const [receipts, setReceipts] = useState([]);
  const [purchases, setPurchases] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    total_pages: 1,
  });

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [loadingPurchase, setLoadingPurchase] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [purchaseId, setPurchaseId] = useState("");
  const [receivedDate, setReceivedDate] = useState(today());
  const [notes, setNotes] = useState("");
  const [quantities, setQuantities] = useState({});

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

  // Mengambil daftar penerimaan barang.
  const fetchReceipts = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      const response = await fetch(
        `/api/good-receipts?${params.toString()}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data penerimaan.");
      }

      setReceipts(result.data || []);

      setPagination(
        result.pagination || {
          page: 1,
          limit: 10,
          total: result.data?.length || 0,
          total_pages: 1,
        }
      );
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setLoading(false);
    }
  }, [page]);

  useEffect(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  // Mengambil Purchase Order yang dapat menerima barang.
  const fetchPurchases = async () => {
    try {
      const response = await fetch("/api/purchases?limit=100", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil Purchase Order.");
      }

      const data = result.data || [];

      setPurchases(
        data.filter((purchase) =>
          ["ORDERED", "PARTIALLY_RECEIVED"].includes(purchase.status)
        )
      );
    } catch (error) {
      showNotification("error", error.message);
    }
  };

  // Membuka form penerimaan barang.
  const openCreateModal = async () => {
    setCreateModalOpen(true);
    setSelectedPurchase(null);
    setPurchaseId("");
    setReceivedDate(today());
    setNotes("");
    setQuantities({});

    await fetchPurchases();
  };

  const closeCreateModal = () => {
    if (saving) return;

    setCreateModalOpen(false);
    setSelectedPurchase(null);
    setPurchaseId("");
    setQuantities({});
    setNotes("");
  };

  // Mengambil detail Purchase Order ketika dipilih.
  const handlePurchaseSelect = async (id) => {
    setPurchaseId(id);
    setSelectedPurchase(null);
    setQuantities({});

    if (!id) return;

    try {
      setLoadingPurchase(true);

      const response = await fetch(`/api/purchases/${id}`, {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil detail Purchase Order.");
      }

      const purchase = result.data;
      setSelectedPurchase(purchase);

      const initialQuantities = {};

      (purchase.items || []).forEach((item) => {
        const ordered = Number(item.quantity || 0);
        const received = Number(item.received_quantity || 0);
        const remaining = Math.max(0, ordered - received);

        initialQuantities[item.id] = remaining > 0 ? String(remaining) : "0";
      });

      setQuantities(initialQuantities);
    } catch (error) {
      showNotification("error", error.message);
      setPurchaseId("");
    } finally {
      setLoadingPurchase(false);
    }
  };

  const handleQuantityChange = (itemId, value) => {
    setQuantities((previous) => ({
      ...previous,
      [itemId]: value,
    }));
  };

  const selectedItems = useMemo(() => {
    if (!selectedPurchase?.items) return [];

    return selectedPurchase.items
      .map((item) => {
        const ordered = Number(item.quantity || 0);
        const received = Number(item.received_quantity || 0);
        const remaining = Math.max(0, ordered - received);

        return {
          ...item,
          ordered,
          received,
          remaining,
          quantityToReceive: Number(quantities[item.id] || 0),
        };
      })
      .filter((item) => item.remaining > 0);
  }, [selectedPurchase, quantities]);

  const totalReceivingItems = selectedItems.reduce(
    (total, item) => total + item.quantityToReceive,
    0
  );

  const totalReceivingValue = selectedItems.reduce(
    (total, item) => total + item.quantityToReceive * Number(item.unit_cost || 0),
    0
  );

  // Menyimpan penerimaan barang.
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!purchaseId || !selectedPurchase) {
      showNotification("error", "Pilih Purchase Order terlebih dahulu.");
      return;
    }

    if (!receivedDate) {
      showNotification("error", "Tanggal penerimaan wajib diisi.");
      return;
    }

    const items = selectedItems
      .filter((item) => item.quantityToReceive > 0)
      .map((item) => ({
        purchase_item_id: item.id,
        quantity_received: item.quantityToReceive,
      }));

    if (items.length === 0) {
      showNotification("error", "Masukkan jumlah barang yang diterima.");
      return;
    }

    for (const item of selectedItems) {
      const quantity = Number(quantities[item.id] || 0);

      if (!Number.isInteger(quantity) || quantity < 0) {
        showNotification("error", "Jumlah penerimaan harus berupa bilangan bulat tidak negatif.");
        return;
      }

      if (quantity > item.remaining) {
        showNotification(
          "error",
          `Jumlah penerimaan ${item.product_name} melebihi sisa pesanan.`
        );
        return;
      }
    }

    try {
      setSaving(true);

      const response = await fetch("/api/good-receipts", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          purchase_id: purchaseId,
          received_date: receivedDate,
          notes: notes.trim(),
          items,
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal menyimpan penerimaan barang.");
      }

      setCreateModalOpen(false);
      setSelectedPurchase(null);
      setPurchaseId("");
      setQuantities({});
      setNotes("");

      showNotification("success", "Penerimaan barang berhasil dicatat.");

      if (page !== 1) {
        setPage(1);
      } else {
        await fetchReceipts();
      }
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setSaving(false);
    }
  };

  // Melihat detail penerimaan.
  const openDetailModal = async (receipt) => {
    setDetailModalOpen(true);
    setSelectedReceipt(null);

    try {
      setLoadingDetail(true);

      const response = await fetch(
        `/api/good-receipts/${receipt.id}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil detail penerimaan.");
      }

      setSelectedReceipt(result.data);
    } catch (error) {
      showNotification("error", error.message);
      setDetailModalOpen(false);
    } finally {
      setLoadingDetail(false);
    }
  };

  const closeDetailModal = () => {
    setDetailModalOpen(false);
    setSelectedReceipt(null);
  };

  const filteredReceipts = useMemo(() => {
    const keyword = search.toLowerCase();

    return receipts.filter((receipt) =>
      [
        receipt.receipt_number,
        receipt.purchase_number,
        receipt.supplier_name,
        receipt.received_by_name,
      ].some((value) => value?.toLowerCase().includes(keyword))
    );
  }, [receipts, search]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Goods Receipts
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Catat dan pantau penerimaan barang dari pemasok.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          + Terima Barang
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

      {/* Summary */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          title="Total Penerimaan"
          value={pagination.total || receipts.length}
          description="Jumlah transaksi penerimaan"
          color="blue"
        />

        <StatCard
          title="Penerimaan Halaman Ini"
          value={receipts.length}
          description="Jumlah transaksi yang sedang ditampilkan"
          color="green"
        />
      </div>

      {/* Receipt Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Riwayat Penerimaan
            </h2>
            <p className="mt-1 text-xs text-gray-500">
              Daftar barang yang sudah diterima dari pemasok.
            </p>
          </div>

          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nomor receipt, PO, pemasok..."
            className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
          />
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">Nomor Receipt</th>
                <th className="px-5 py-4 font-semibold">Purchase Order</th>
                <th className="px-5 py-4 font-semibold">Pemasok</th>
                <th className="px-5 py-4 font-semibold">Tanggal Terima</th>
                <th className="px-5 py-4 font-semibold">Diterima Oleh</th>
                <th className="px-5 py-4 text-right font-semibold">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-gray-500">
                    Memuat riwayat penerimaan...
                  </td>
                </tr>
              ) : filteredReceipts.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-gray-500">
                    Tidak ada penerimaan barang ditemukan.
                  </td>
                </tr>
              ) : (
                filteredReceipts.map((receipt) => (
                  <tr key={receipt.id} className="transition hover:bg-gray-50">
                    <td className="px-5 py-4 font-medium text-gray-900">
                      {receipt.receipt_number}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {receipt.purchase_number || "-"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {receipt.supplier_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(receipt.received_date)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {receipt.received_by_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => openDetailModal(receipt)}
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
            Halaman {pagination.page || page} dari {pagination.total_pages || 1}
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
                  Math.min(pagination.total_pages || 1, current + 1)
                )
              }
              disabled={page >= (pagination.total_pages || 1) || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create Receipt Modal */}
      {createModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-4xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Terima Barang
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Pilih Purchase Order dan masukkan jumlah barang yang diterima.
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
                <FormField label="Purchase Order" required>
                  <select
                    value={purchaseId}
                    onChange={(event) => handlePurchaseSelect(event.target.value)}
                    required
                    className="form-input"
                  >
                    <option value="">Pilih Purchase Order</option>
                    {purchases.map((purchase) => (
                      <option key={purchase.id} value={purchase.id}>
                        {purchase.purchase_number} - {purchase.supplier_name} ({purchase.status})
                      </option>
                    ))}
                  </select>

                  {purchases.length === 0 && (
                    <p className="mt-1 text-xs text-gray-500">
                      Tidak ada Purchase Order yang dapat menerima barang.
                    </p>
                  )}
                </FormField>

                <FormField label="Tanggal Penerimaan" required>
                  <input
                    type="date"
                    value={receivedDate}
                    onChange={(event) => setReceivedDate(event.target.value)}
                    required
                    className="form-input"
                  />
                </FormField>
              </div>

              {loadingPurchase && (
                <p className="py-6 text-center text-sm text-gray-500">
                  Memuat detail Purchase Order...
                </p>
              )}

              {selectedPurchase && (
                <div className="space-y-4">
                  <div className="grid grid-cols-1 gap-3 rounded-lg bg-gray-50 p-4 sm:grid-cols-3">
                    <div>
                      <p className="text-xs text-gray-500">Nomor PO</p>
                      <p className="mt-1 font-medium text-gray-900">
                        {selectedPurchase.purchase_number}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-500">Pemasok</p>
                      <p className="mt-1 font-medium text-gray-900">
                        {selectedPurchase.supplier_name}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-gray-500">Status PO</p>
                      <p className="mt-1 font-medium text-gray-900">
                        {selectedPurchase.status}
                      </p>
                    </div>
                  </div>

                  <div>
                    <h3 className="mb-3 font-semibold text-gray-900">
                      Barang dalam Purchase Order
                    </h3>

                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                      <table className="w-full min-w-[750px] text-left text-sm">
                        <thead className="bg-gray-50 text-xs text-gray-500">
                          <tr>
                            <th className="px-4 py-3">Produk</th>
                            <th className="px-4 py-3">Dipesan</th>
                            <th className="px-4 py-3">Sudah Diterima</th>
                            <th className="px-4 py-3">Sisa</th>
                            <th className="w-36 px-4 py-3">Diterima Sekarang</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100">
                          {selectedItems.length === 0 ? (
                            <tr>
                              <td colSpan="5" className="px-4 py-8 text-center text-gray-500">
                                Seluruh barang pada Purchase Order ini sudah diterima.
                              </td>
                            </tr>
                          ) : (
                            selectedItems.map((item) => (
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
                                  {item.ordered}
                                </td>

                                <td className="px-4 py-3 text-gray-600">
                                  {item.received}
                                </td>

                                <td className="px-4 py-3 font-medium text-gray-900">
                                  {item.remaining}
                                </td>

                                <td className="px-4 py-3">
                                  <input
                                    type="number"
                                    min="0"
                                    max={item.remaining}
                                    step="1"
                                    value={quantities[item.id] ?? "0"}
                                    onChange={(event) =>
                                      handleQuantityChange(item.id, event.target.value)
                                    }
                                    className="w-full rounded-lg border border-gray-300 px-2 py-2 text-sm outline-none focus:border-blue-500"
                                  />
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div className="flex flex-col gap-2 rounded-lg border border-blue-100 bg-blue-50 p-4 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-medium text-blue-900">
                        Ringkasan Penerimaan
                      </p>
                      <p className="mt-1 text-xs text-blue-700">
                        {totalReceivingItems} unit barang akan diterima.
                      </p>
                    </div>

                    <p className="text-lg font-bold text-blue-900">
                      {formatRupiah(totalReceivingValue)}
                    </p>
                  </div>
                </div>
              )}

              <FormField label="Catatan">
                <textarea
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                  rows="3"
                  placeholder="Catatan kondisi barang atau informasi penerimaan..."
                  className="form-input resize-none"
                />
              </FormField>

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
                  disabled={saving || !selectedPurchase || totalReceivingItems <= 0}
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving ? "Menyimpan..." : "Simpan Penerimaan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Receipt Detail Modal */}
      {detailModalOpen && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  Detail Penerimaan
                </h2>
                <p className="mt-1 text-xs text-gray-500">
                  Informasi lengkap barang yang telah diterima.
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
                Memuat detail penerimaan...
              </div>
            ) : selectedReceipt ? (
              <div className="space-y-5 p-6">
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <DetailField
                    label="Nomor Receipt"
                    value={selectedReceipt.receipt_number}
                  />
                  <DetailField
                    label="Purchase Order"
                    value={selectedReceipt.purchase_number}
                  />
                  <DetailField
                    label="Pemasok"
                    value={selectedReceipt.supplier_name}
                  />
                  <DetailField
                    label="Tanggal Penerimaan"
                    value={formatDate(selectedReceipt.received_date)}
                  />
                  <DetailField
                    label="Diterima Oleh"
                    value={selectedReceipt.received_by_name}
                  />
                  <DetailField
                    label="Status Purchase"
                    value={selectedReceipt.purchase_status}
                  />
                </div>

                <div>
                  <h3 className="mb-3 font-semibold text-gray-900">
                    Barang yang Diterima
                  </h3>

                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-gray-50 text-xs text-gray-500">
                        <tr>
                          <th className="px-4 py-3">Produk</th>
                          <th className="px-4 py-3">SKU</th>
                          <th className="px-4 py-3">Jumlah</th>
                          <th className="px-4 py-3">Harga Beli</th>
                          <th className="px-4 py-3">Subtotal</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {(selectedReceipt.items || []).map((item) => (
                          <tr key={item.id}>
                            <td className="px-4 py-3 font-medium text-gray-900">
                              {item.product_name}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.sku || "-"}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {item.quantity_received}
                            </td>
                            <td className="px-4 py-3 text-gray-600">
                              {formatRupiah(item.unit_cost)}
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

                <div className="rounded-lg bg-gray-50 p-4">
                  <p className="text-xs text-gray-500">Catatan</p>
                  <p className="mt-1 text-sm text-gray-800">
                    {selectedReceipt.notes || "Tidak ada catatan."}
                  </p>
                </div>

                <div className="flex justify-end border-t border-gray-100 pt-4">
                  <button
                    onClick={closeDetailModal}
                    className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
                  >
                    Tutup
                  </button>
                </div>
              </div>
            ) : null}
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
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-gray-500">{title}</p>
        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}>
          {title === "Total Penerimaan" ? "TOTAL" : "HALAMAN"}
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
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-medium text-gray-900">
        {value || "-"}
      </p>
    </div>
  );
}
