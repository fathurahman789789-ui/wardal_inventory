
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

  const date = new Date(`${String(value).slice(0, 10)}T00:00:00`);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const formatRupiah = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const getErrorMessage = (result, fallback) =>
  result?.message || fallback;

export default function GoodReceiptsPage() {
  const [receipts, setReceipts] = useState([]);
  const [purchases, setPurchases] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [createModalOpen, setCreateModalOpen] = useState(false);
  const [detailModalOpen, setDetailModalOpen] = useState(false);

  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [selectedReceipt, setSelectedReceipt] = useState(null);

  const [loadingPurchases, setLoadingPurchases] = useState(false);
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

  // ALERT FORM
  const [formAlert, setFormAlert] = useState({
    open: false,
    title: "Penerimaan Barang Tidak Valid",
    message: "",
  });

  const showFormAlert = (message, title) => {
    setFormAlert({
      open: true,
      title: title || "Penerimaan Barang Tidak Valid",
      message,
    });
  };

  const closeFormAlert = () => {
    setFormAlert({
      open: false,
      title: "Penerimaan Barang Tidak Valid",
      message: "",
    });
  };

  // NOTIFICATION
  const showNotification = (type, message) => {
    setNotification({ type, message });
  };

  const clearNotification = () => {
    setNotification({ type: "", message: "" });
  };

  // SEARCH DEBOUNCE
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  // FETCH RECEIPTS
  const fetchReceipts = useCallback(async () => {
    try {
      setLoading(true);

      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      const response = await fetch(
        `/api/good-receipts?${params.toString()}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          getErrorMessage(
            result,
            "Gagal mengambil data penerimaan barang."
          )
        );
      }

      setReceipts(result.data || []);

      setPagination({
        page: Number(result.pagination?.page || page),
        limit: Number(result.pagination?.limit || 10),
        total: Number(result.pagination?.total || 0),
        totalPages: Math.max(
          1,
          Number(result.pagination?.totalPages || 1)
        ),
      });
    } catch (error) {
      setReceipts([]);
      showNotification("error", error.message);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch]);

  useEffect(() => {
    fetchReceipts();
  }, [fetchReceipts]);

  // FETCH PURCHASES
  const fetchPurchases = async () => {
    try {
      setLoadingPurchases(true);

      const response = await fetch(
        "/api/purchases?page=1&limit=100",
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          getErrorMessage(
            result,
            "Gagal mengambil Purchase Order."
          )
        );
      }

      const availablePurchases = (result.data || []).filter(
        (purchase) =>
          ["ORDERED", "PARTIALLY_RECEIVED"].includes(
            purchase.status
          )
      );

      setPurchases(availablePurchases);
    } catch (error) {
      showNotification("error", error.message);
      setPurchases([]);
    } finally {
      setLoadingPurchases(false);
    }
  };

  // RESET FORM
  const resetForm = () => {
    setPurchaseId("");
    setSelectedPurchase(null);
    setReceivedDate(today());
    setNotes("");
    setQuantities({});
    closeFormAlert();
  };

  const openCreateModal = async () => {
    clearNotification();
    resetForm();
    setCreateModalOpen(true);

    await fetchPurchases();
  };

  const closeCreateModal = () => {
    if (saving) return;

    setCreateModalOpen(false);
    resetForm();
  };

  // FETCH PURCHASE DETAIL
  const handlePurchaseSelect = async (id) => {
    setPurchaseId(id);
    setSelectedPurchase(null);
    setQuantities({});
    closeFormAlert();

    if (!id) return;

    try {
      setLoadingPurchase(true);

      const purchaseResponse = await fetch(
        `/api/purchases/${id}`,
        { cache: "no-store" }
      );

      const purchaseResult = await purchaseResponse.json();

      if (!purchaseResponse.ok || !purchaseResult.success) {
        throw new Error(
          getErrorMessage(
            purchaseResult,
            "Gagal mengambil detail Purchase."
          )
        );
      }

      const purchase = purchaseResult.data;

      if (
        !["ORDERED", "PARTIALLY_RECEIVED"].includes(
          purchase.status
        )
      ) {
        throw new Error(
          "Purchase Order ini tidak dapat menerima barang lagi."
        );
      }

      const receiptParams = new URLSearchParams({
        page: "1",
        limit: "100",
        purchase_id: id,
      });

      const receiptResponse = await fetch(
        `/api/good-receipts?${receiptParams.toString()}`,
        { cache: "no-store" }
      );

      const receiptResult = await receiptResponse.json();

      if (!receiptResponse.ok || !receiptResult.success) {
        throw new Error(
          getErrorMessage(
            receiptResult,
            "Gagal mengambil riwayat penerimaan."
          )
        );
      }

      const receiptList = receiptResult.data || [];

      const receiptDetails = await Promise.all(
        receiptList.map(async (receipt) => {
          const response = await fetch(
            `/api/good-receipts/${receipt.id}`,
            { cache: "no-store" }
          );

          const result = await response.json();

          if (!response.ok || !result.success) {
            throw new Error(
              getErrorMessage(
                result,
                "Gagal mengambil detail penerimaan sebelumnya."
              )
            );
          }

          return result.data;
        })
      );

      const receivedMap = {};

      receiptDetails.forEach((receipt) => {
        (receipt.items || []).forEach((item) => {
          const itemId = item.purchase_item_id;

          receivedMap[itemId] =
            (receivedMap[itemId] || 0) +
            Number(item.quantity_received || 0);
        });
      });

      const items = (purchase.items || []).map((item) => {
        const ordered = Number(item.quantity || 0);
        const received = receivedMap[item.id] || 0;
        const remaining = Math.max(0, ordered - received);

        return {
          ...item,
          ordered_quantity: ordered,
          received_quantity: received,
          remaining_quantity: remaining,
        };
      });

      const updatedPurchase = {
        ...purchase,
        items,
      };

      setSelectedPurchase(updatedPurchase);

      const initialQuantities = {};

      items.forEach((item) => {
        initialQuantities[item.id] = String(
          item.remaining_quantity
        );
      });

      setQuantities(initialQuantities);
    } catch (error) {
      showFormAlert(
        error.message,
        "Gagal Memuat Purchase Order"
      );

      setPurchaseId("");
      setSelectedPurchase(null);
    } finally {
      setLoadingPurchase(false);
    }
  };

  // QUANTITY INPUT
  const handleQuantityChange = (itemId, value) => {
    setQuantities((previous) => ({
      ...previous,
      [itemId]: value,
    }));
  };

  // SELECTED ITEMS
  const selectedItems = useMemo(() => {
    if (!selectedPurchase?.items) return [];

    return selectedPurchase.items
      .filter((item) => item.remaining_quantity > 0)
      .map((item) => ({
        ...item,
        quantityToReceive:
          quantities[item.id] === undefined
            ? 0
            : Number(quantities[item.id]),
      }));
  }, [selectedPurchase, quantities]);

  const totalReceivingItems = useMemo(() => {
    return selectedItems.reduce(
      (total, item) =>
        total +
        (Number.isFinite(item.quantityToReceive)
          ? item.quantityToReceive
          : 0),
      0
    );
  }, [selectedItems]);

  const totalReceivingValue = useMemo(() => {
    return selectedItems.reduce(
      (total, item) =>
        total +
        (Number.isFinite(item.quantityToReceive)
          ? item.quantityToReceive
          : 0) *
          Number(item.unit_cost || 0),
      0
    );
  }, [selectedItems]);

  // VALIDASI JUMLAH
  const quantityError = useMemo(() => {
    for (const item of selectedItems) {
      const rawValue = quantities[item.id] ?? "0";
      const quantity = Number(rawValue);

      if (
        rawValue === "" ||
        !Number.isSafeInteger(quantity) ||
        quantity < 0
      ) {
        return `Jumlah penerimaan ${item.product_name} harus berupa bilangan bulat tidak negatif.`;
      }

      if (quantity > item.remaining_quantity) {
        return `Jumlah penerimaan ${item.product_name} melebihi sisa pesanan (${item.remaining_quantity}).`;
      }
    }

    return "";
  }, [selectedItems, quantities]);

  // SUBMIT RECEIPT
  const handleSubmit = async (event) => {
    event.preventDefault();
    closeFormAlert();
    clearNotification();

    if (!purchaseId || !selectedPurchase) {
      showFormAlert(
        "Pilih Purchase Order terlebih dahulu."
      );
      return;
    }

    if (!receivedDate) {
      showFormAlert(
        "Tanggal penerimaan wajib diisi."
      );
      return;
    }

    if (quantityError) {
      showFormAlert(quantityError);
      return;
    }

    const items = selectedItems
      .filter((item) => item.quantityToReceive > 0)
      .map((item) => ({
        purchase_item_id: item.id,
        quantity_received: item.quantityToReceive,
      }));

    if (items.length === 0) {
      showFormAlert(
        "Masukkan jumlah barang yang akan diterima. Minimal satu barang harus memiliki jumlah penerimaan lebih dari 0."
      );
      return;
    }

    if (notes.trim().length > 1000) {
      showFormAlert(
        "Catatan penerimaan tidak boleh lebih dari 1000 karakter."
      );
      return;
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
        throw new Error(
          getErrorMessage(
            result,
            "Gagal menyimpan penerimaan barang."
          )
        );
      }

      setCreateModalOpen(false);
      resetForm();

      showNotification(
        "success",
        `Penerimaan ${result.data?.receipt_number || ""} berhasil dicatat.`
      );

      if (page !== 1) {
        setPage(1);
      } else {
        await fetchReceipts();
      }

      await fetchPurchases();
    } catch (error) {
      showFormAlert(
        error.message,
        "Gagal Menyimpan Penerimaan"
      );
    } finally {
      setSaving(false);
    }
  };

  // RECEIPT DETAIL
  const openDetailModal = async (receipt) => {
    setDetailModalOpen(true);
    setSelectedReceipt(null);
    clearNotification();

    try {
      setLoadingDetail(true);

      const response = await fetch(
        `/api/good-receipts/${receipt.id}`,
        { cache: "no-store" }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          getErrorMessage(
            result,
            "Gagal mengambil detail penerimaan."
          )
        );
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

  // SUMMARY
  const summary = useMemo(() => {
    return {
      total: pagination.total,
      currentPage: receipts.length,
    };
  }, [pagination.total, receipts]);

  // RENDER
  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">
            Goods Receipts
          </h1>

          <p className="mt-1 text-sm text-slate-500">
            Catat dan pantau penerimaan barang dari supplier.
          </p>
        </div>

        <button
          onClick={openCreateModal}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700 hover:cursor-pointer"
        >
          + Terima Barang
        </button>
      </div>

      {/* NOTIFICATION */}
      {notification.message && (
        <div
          className={`flex items-start justify-between gap-3 rounded-xl border px-4 py-3 text-sm ${
            notification.type === "success"
              ? "border-emerald-200 bg-emerald-50 text-emerald-700"
              : "border-red-200 bg-red-50 text-red-700"
          }`}
        >
          <p>{notification.message}</p>

          <button
            onClick={clearNotification}
            className="font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* SUMMARY */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <StatCard
          title="Total Penerimaan"
          value={summary.total}
          description="Seluruh transaksi penerimaan"
          color="blue"
        />

        <StatCard
          title="Penerimaan Halaman Ini"
          value={summary.currentPage}
          description="Transaksi yang sedang ditampilkan"
          color="green"
        />
      </div>

      {/* RECEIPT TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-slate-800">
              Riwayat Penerimaan
            </h2>

            <p className="mt-1 text-xs text-slate-500">
              Daftar barang yang sudah diterima dari supplier.
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nomor receipt, PO, supplier..."
              className="w-full rounded-xl border border-slate-200 px-3 py-2.5 text-sm outline-none focus:border-blue-500 sm:w-72"
            />

            <button
              onClick={fetchReceipts}
              disabled={loading}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
            >
              Muat Ulang
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4">Nomor Receipt</th>
                <th className="px-5 py-4">Purchase Order</th>
                <th className="px-5 py-4">Supplier</th>
                <th className="px-5 py-4">Tanggal Terima</th>
                <th className="px-5 py-4">Diterima Oleh</th>
                <th className="px-5 py-4 text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-500">
                    Memuat riwayat penerimaan...
                  </td>
                </tr>
              ) : receipts.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-500">
                    Belum ada data penerimaan barang.
                  </td>
                </tr>
              ) : (
                receipts.map((receipt) => (
                  <tr key={receipt.id} className="transition hover:bg-slate-50">
                    <td className="px-5 py-4 font-semibold text-slate-800">
                      {receipt.receipt_number}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {receipt.purchase_number || "-"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {receipt.supplier_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {formatDate(receipt.received_date)}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {receipt.received_by_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-right">
                      <button
                        onClick={() => openDetailModal(receipt)}
                        className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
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
        <div className="flex flex-col gap-3 border-t border-slate-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-slate-500">
            Total {pagination.total} penerimaan
          </p>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1 || loading}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-xs text-slate-600">
              {page} / {pagination.totalPages}
            </span>

            <button
              onClick={() =>
                setPage((current) =>
                  Math.min(pagination.totalPages, current + 1)
                )
              }
              disabled={page >= pagination.totalPages || loading}
              className="rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-600 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {/* CREATE RECEIPT MODAL */}
      {createModalOpen && (
        <Modal
          title="Terima Barang"
          description="Catat barang yang diterima berdasarkan Purchase Order."
          onClose={closeCreateModal}
          wide
        >
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <FormField label="Purchase Order" required>
                <select
                  value={purchaseId}
                  onChange={(event) => handlePurchaseSelect(event.target.value)}
                  required
                  disabled={loadingPurchases || saving}
                  className="form-input"
                >
                  <option value="">Pilih Purchase Order</option>

                  {purchases.map((purchase) => (
                    <option key={purchase.id} value={purchase.id}>
                      {purchase.purchase_number} - {purchase.supplier_name} (
                      {purchase.status})
                    </option>
                  ))}
                </select>

                {loadingPurchases && (
                  <p className="mt-1 text-xs text-slate-500">
                    Memuat Purchase Order...
                  </p>
                )}

                {!loadingPurchases && purchases.length === 0 && (
                  <p className="mt-1 text-xs text-amber-600">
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
                  disabled={saving}
                  className="form-input"
                />
              </FormField>
            </div>

            {loadingPurchase && (
              <div className="rounded-xl bg-slate-50 py-10 text-center text-sm text-slate-500">
                Memuat detail Purchase Order dan riwayat penerimaan...
              </div>
            )}

            {selectedPurchase && !loadingPurchase && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-3">
                  <Info label="Nomor PO" value={selectedPurchase.purchase_number} />
                  <Info label="Supplier" value={selectedPurchase.supplier_name} />
                  <Info label="Status Purchase" value={selectedPurchase.status} />
                </div>

                <div>
                  <div className="mb-3">
                    <h3 className="font-semibold text-slate-800">
                      Barang dalam Purchase Order
                    </h3>

                    <p className="mt-1 text-xs text-slate-500">
                      Masukkan jumlah barang yang benar-benar diterima.
                    </p>
                  </div>

                  <div className="overflow-x-auto rounded-xl border border-slate-200">
                    <table className="w-full min-w-[760px] text-left text-sm">
                      <thead className="bg-slate-50 text-xs text-slate-500">
                        <tr>
                          <th className="px-4 py-3">Produk</th>
                          <th className="px-4 py-3 text-right">Dipesan</th>
                          <th className="px-4 py-3 text-right">Diterima</th>
                          <th className="px-4 py-3 text-right">Sisa</th>
                          <th className="w-40 px-4 py-3 text-right">
                            Terima Sekarang
                          </th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-slate-100">
                        {selectedItems.length === 0 ? (
                          <tr>
                            <td colSpan="5" className="px-4 py-10 text-center text-slate-500">
                              Semua barang pada Purchase Order ini sudah diterima.
                            </td>
                          </tr>
                        ) : (
                          selectedItems.map((item) => (
                            <tr key={item.id}>
                              <td className="px-4 py-3">
                                <p className="font-medium text-slate-800">
                                  {item.product_name}
                                </p>

                                <p className="mt-1 text-xs text-slate-400">
                                  {item.sku || "-"}
                                </p>
                              </td>

                              <td className="px-4 py-3 text-right text-slate-600">
                                {item.ordered_quantity}
                              </td>

                              <td className="px-4 py-3 text-right text-slate-600">
                                {item.received_quantity}
                              </td>

                              <td className="px-4 py-3 text-right font-semibold text-slate-800">
                                {item.remaining_quantity}
                              </td>

                              <td className="px-4 py-3">
                                <input
                                  type="number"
                                  min="0"
                                  max={item.remaining_quantity}
                                  step="1"
                                  value={quantities[item.id] ?? "0"}
                                  onChange={(event) =>
                                    handleQuantityChange(item.id, event.target.value)
                                  }
                                  disabled={saving}
                                  className="w-full rounded-lg border border-slate-200 px-3 py-2 text-right outline-none focus:border-blue-500"
                                />
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>

                <div className="rounded-xl border border-blue-100 bg-blue-50 p-4">
                  <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <p className="text-sm font-semibold text-blue-900">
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

                {quantityError && (
                  <p className="rounded-lg bg-red-50 p-3 text-sm text-red-700">
                    {quantityError}
                  </p>
                )}

                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                  Stok produk akan bertambah setelah penerimaan ini berhasil disimpan.
                </div>
              </div>
            )}

            <FormField label="Catatan">
              <textarea
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                rows="3"
                disabled={saving}
                placeholder="Catatan kondisi barang atau informasi penerimaan..."
                className="form-input resize-none"
              />
            </FormField>

            <div className="flex justify-end gap-3 border-t border-slate-100 pt-4">
              <button
                type="button"
                onClick={closeCreateModal}
                disabled={saving}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                type="submit"
                disabled={
                  saving ||
                  loadingPurchase ||
                  !selectedPurchase ||
                  totalReceivingItems <= 0 ||
                  Boolean(quantityError)
                }
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {saving ? "Menyimpan..." : "Simpan Penerimaan"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* RECEIPT DETAIL MODAL */}
      {detailModalOpen && (
        <Modal
          title="Detail Penerimaan"
          description="Informasi barang yang telah diterima."
          onClose={closeDetailModal}
          wide
        >
          {loadingDetail ? (
            <div className="py-12 text-center text-sm text-slate-500">
              Memuat detail penerimaan...
            </div>
          ) : selectedReceipt ? (
            <div className="space-y-5">
              <div className="grid grid-cols-1 gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-3">
                <Info label="Nomor Receipt" value={selectedReceipt.receipt_number} />
                <Info label="Purchase Order" value={selectedReceipt.purchase_number} />
                <Info label="Supplier" value={selectedReceipt.supplier_name} />
                <Info label="Tanggal Penerimaan" value={formatDate(selectedReceipt.received_date)} />
                <Info label="Diterima Oleh" value={selectedReceipt.received_by_name} />
                <Info label="Status Purchase" value={selectedReceipt.purchase_status} />
              </div>

              <div>
                <h3 className="mb-3 font-semibold text-slate-800">
                  Barang yang Diterima
                </h3>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[650px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Produk</th>
                        <th className="px-4 py-3">SKU</th>
                        <th className="px-4 py-3 text-right">Jumlah</th>
                        <th className="px-4 py-3 text-right">Harga Beli</th>
                        <th className="px-4 py-3 text-right">Subtotal</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {(selectedReceipt.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3 font-medium text-slate-800">
                            {item.product_name}
                          </td>

                          <td className="px-4 py-3 text-slate-600">
                            {item.sku || "-"}
                          </td>

                          <td className="px-4 py-3 text-right text-slate-600">
                            {item.quantity_received}
                          </td>

                          <td className="px-4 py-3 text-right text-slate-600">
                            {formatRupiah(item.unit_cost)}
                          </td>

                          <td className="px-4 py-3 text-right font-medium text-slate-800">
                            {formatRupiah(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="mb-3 font-semibold text-slate-800">
                  Perubahan Stok
                </h3>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[600px] text-left text-sm">
                    <thead className="bg-slate-50 text-xs text-slate-500">
                      <tr>
                        <th className="px-4 py-3">Produk</th>
                        <th className="px-4 py-3 text-right">Stok Sebelum</th>
                        <th className="px-4 py-3 text-right">Perubahan</th>
                        <th className="px-4 py-3 text-right">Stok Sesudah</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {(selectedReceipt.stock_movements || []).length === 0 ? (
                        <tr>
                          <td colSpan="4" className="px-4 py-8 text-center text-slate-500">
                            Tidak ada data perubahan stok.
                          </td>
                        </tr>
                      ) : (
                        selectedReceipt.stock_movements.map((movement, index) => (
                          <tr key={`${movement.product_id}-${index}`}>
                            <td className="px-4 py-3">
                              <p className="font-medium text-slate-800">
                                {movement.product_name}
                              </p>

                              <p className="text-xs text-slate-400">
                                {movement.sku}
                              </p>
                            </td>

                            <td className="px-4 py-3 text-right text-slate-600">
                              {movement.stock_before}
                            </td>

                            <td className="px-4 py-3 text-right font-semibold text-emerald-600">
                              +{movement.quantity_change}
                            </td>

                            <td className="px-4 py-3 text-right font-semibold text-slate-800">
                              {movement.stock_after}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="rounded-xl bg-slate-50 p-4">
                <p className="text-xs font-semibold uppercase text-slate-400">
                  Catatan
                </p>

                <p className="mt-2 text-sm text-slate-700">
                  {selectedReceipt.notes || "Tidak ada catatan."}
                </p>
              </div>

              <div className="flex justify-end border-t border-slate-100 pt-4">
                <button
                  onClick={closeDetailModal}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : null}
        </Modal>
      )}

      {/* FORM ALERT MODAL */}
      {formAlert.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/50 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-red-100 text-red-600">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  className="h-5 w-5"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M12 9v4m0 4h.01M10.3 3.9 1.8 18.6A1.6 1.6 0 0 0 3.2 21h17.6a1.6 1.6 0 0 0 1.4-2.4L13.7 3.9a1.9 1.9 0 0 0-3.4 0Z"
                  />
                </svg>
              </div>

              <div className="min-w-0 flex-1">
                <h3 className="text-lg font-bold text-slate-800">
                  {formAlert.title}
                </h3>

                <p className="mt-2 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                  {formAlert.message}
                </p>
              </div>
            </div>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={closeFormAlert}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// COMPONENTS

function StatCard({ title, value, description, color }) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-emerald-50 text-emerald-600",
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium text-slate-500">
          {title}
        </p>

        <span className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}>
          {color === "blue" ? "TOTAL" : "HALAMAN"}
        </span>
      </div>

      <p className="mt-3 text-2xl font-bold text-slate-800">
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-400">
        {description}
      </p>
    </div>
  );
}

function FormField({ label, required, children }) {
  return (
    <div>
      <label className="mb-1.5 block text-sm font-medium text-slate-700">
        {label}

        {required && (
          <span className="ml-1 text-red-500">*</span>
        )}
      </label>

      {children}
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div>
      <p className="text-xs text-slate-400">
        {label}
      </p>

      <p className="mt-1 text-sm font-semibold text-slate-800">
        {value || "-"}
      </p>
    </div>
  );
}

function Modal({
  title,
  description,
  onClose,
  children,
  wide = false,
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-slate-900/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        className={`my-auto max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white shadow-xl ${
          wide ? "max-w-5xl" : "max-w-md"
        }`}
      >
        <div className="flex items-start justify-between border-b border-slate-200 px-6 py-5">
          <div>
            <h2 className="text-lg font-bold text-slate-800">
              {title}
            </h2>

            {description && (
              <p className="mt-1 text-xs text-slate-500">
                {description}
              </p>
            )}
          </div>

          <button
            type="button"
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            &times;
          </button>
        </div>

        <div className="p-6">
          {children}
        </div>
      </div>

      <style jsx>{`
        .form-input {
          width: 100%;
          border: 1px solid #e2e8f0;
          border-radius: 0.75rem;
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
          background: #f8fafc;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
}
