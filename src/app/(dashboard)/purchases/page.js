"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const STATUSES = [
  "ORDERED",
  "PARTIALLY_RECEIVED",
  "RECEIVED",
  "CANCELLED",
];

const STATUS_LABELS = {
  ORDERED: "Dipesan",
  PARTIALLY_RECEIVED: "Sebagian Diterima",
  RECEIVED: "Diterima",
  CANCELLED: "Dibatalkan",
};

const STATUS_STYLES = {
  ORDERED: "bg-blue-100 text-blue-700",
  PARTIALLY_RECEIVED: "bg-amber-100 text-amber-700",
  RECEIVED: "bg-emerald-100 text-emerald-700",
  CANCELLED: "bg-red-100 text-red-700",
};

const currency = (value) =>
  new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Number(value) || 0);

const dateFormat = (value) => {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const emptyForm = () => ({
  supplier_id: "",
  purchase_date: new Date().toISOString().slice(0, 10),
  discount: 0,
  tax: 0,
  notes: "",
  items: [
    {
      product_id: "",
      quantity: 1,
      unit_cost: 0,
    },
  ],
});

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);
  

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
  });

  const [editingPurchase, setEditingPurchase] = useState(null);
  const [showForm, setShowForm] = useState(false);
  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [confirmCancel, setConfirmCancel] = useState(null);

  const [form, setForm] = useState(emptyForm());

  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) params.set("search", search.trim());
      if (status) params.set("status", status);

      const response = await fetch(`/api/purchases?${params}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data pembelian.");
      }

      setPurchases(result.data || []);
      setPagination({
        total: result.pagination?.total || 0,
        totalPages:
          result.pagination?.totalPages ||
          result.pagination?.total_pages ||
          1,
      });
    } catch (err) {
      setError(err.message);
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, status]);

    
  const loadMasterData = useCallback(async () => {
    try {
      const [supplierResponse, productResponse] = await Promise.all([
        fetch("/api/suppliers?limit=100"),
        fetch("/api/products?limit=100"),
      ]);

      const supplierResult = await supplierResponse.json();
      const productResult = await productResponse.json();

      if (!supplierResponse.ok || !supplierResult.success) {
        throw new Error(
          supplierResult.message || "Gagal mengambil data supplier."
        );
      }

      if (!productResponse.ok || !productResult.success) {
        throw new Error(
          productResult.message || "Gagal mengambil data produk."
        );
      }

      setSuppliers(
        (supplierResult.data || []).filter(
          (supplier) => supplier.is_active !== false
        )
      );

      setProducts(
        (productResult.data || []).filter(
          (product) => product.is_active !== false
        )
      );
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

  const summary = useMemo(() => {
    return {
      total: pagination.total,
      ordered: purchases.filter((item) => item.status === "ORDERED").length,
      received: purchases.filter((item) => item.status === "RECEIVED").length,
      cancelled: purchases.filter((item) => item.status === "CANCELLED").length,
    };
  }, [purchases, pagination.total]);

  const subtotal = useMemo(() => {
    return form.items.reduce((total, item) => {
      return (
        total +
        (Number(item.quantity) || 0) * (Number(item.unit_cost) || 0)
      );
    }, 0);
  }, [form.items]);

  const total = useMemo(() => {
    return (
      subtotal -
      (Number(form.discount) || 0) +
      (Number(form.tax) || 0)
    );
  }, [subtotal, form.discount, form.tax]);

  const updateForm = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const updateItem = (index, field, value) => {
    setForm((prev) => {
      const items = [...prev.items];

      items[index] = {
        ...items[index],
        [field]: value,
      };

      if (field === "product_id") {
        const product = products.find((item) => item.id === value);

        items[index].unit_cost = Number(
          product?.purchase_price || product?.unit_cost || 0
        );
      }

      return {
        ...prev,
        items,
      };
    });
  };

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          product_id: "",
          quantity: 1,
          unit_cost: 0,
        },
      ],
    }));
  };

  const removeItem = (index) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter((_, itemIndex) => itemIndex !== index),
    }));
  };

  const openCreateForm = () => {
    setError("");
    setForm(emptyForm());
    setShowForm(true);
  };

  const createPurchase = async (event) => {
    event.preventDefault();
    setError("");

    if (!form.supplier_id) {
      setError("Pilih supplier terlebih dahulu.");
      return;
    }

    if (!form.items.length) {
      setError("Tambahkan minimal satu produk.");
      return;
    }

    const hasInvalidItem = form.items.some(
      (item) =>
        !item.product_id ||
        !Number.isInteger(Number(item.quantity)) ||
        Number(item.quantity) <= 0 ||
        !Number.isFinite(Number(item.unit_cost)) ||
        Number(item.unit_cost) < 0
    );

    if (hasInvalidItem) {
      setError("Periksa kembali produk, jumlah, dan harga pembelian.");
      return;
    }

    const productIds = form.items.map((item) => item.product_id);

    if (new Set(productIds).size !== productIds.length) {
      setError("Produk yang sama tidak boleh dimasukkan dua kali.");
      return;
    }

    if (
      Number(form.discount) < 0 ||
      Number(form.tax) < 0 ||
      Number(form.discount) > subtotal
    ) {
      setError("Periksa kembali nilai diskon dan pajak.");
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch("/api/purchases", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          supplier_id: form.supplier_id,
          purchase_date: form.purchase_date,
          discount: Number(form.discount),
          tax: Number(form.tax),
          notes: form.notes,
          items: form.items.map((item) => ({
            product_id: item.product_id,
            quantity: Number(item.quantity),
            unit_cost: Number(item.unit_cost),
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal membuat pembelian.");
      }

      setShowForm(false);
      setForm(emptyForm());
      await loadPurchases();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const openDetail = async (purchaseId) => {
    setSelectedPurchase(null);
    setDetailLoading(true);
    setError("");

    try {
      const response = await fetch(`/api/purchases/${purchaseId}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil detail pembelian.");
      }

      setSelectedPurchase(result.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setDetailLoading(false);
    }
  };

  const cancelPurchase = async () => {
    if (!confirmCancel) return;

    setSubmitting(true);
    setError("");

    try {
      const response = await fetch(
        `/api/purchases/${confirmCancel.id}`,
        {
          method: "DELETE",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal membatalkan pembelian.");
      }

      setConfirmCancel(null);
      setSelectedPurchase(null);
      await loadPurchases();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-slate-800">
            Purchases
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Kelola pembelian barang dari supplier.
          </p>
        </div>

        <button
          onClick={openCreateForm}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
        >
          + Tambah Pembelian
        </button>
      </div>

      {/* Error */}
      {error && (
        <div className="flex items-center justify-between rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button
            onClick={() => setError("")}
            className="font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* Summary */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          title="Total Pembelian"
          value={summary.total}
          description="Seluruh transaksi"
        />
        <SummaryCard
          title="Dipesan"
          value={summary.ordered}
          description="Pada halaman ini"
        />
        <SummaryCard
          title="Diterima"
          value={summary.received}
          description="Pada halaman ini"
        />
        <SummaryCard
          title="Dibatalkan"
          value={summary.cancelled}
          description="Pada halaman ini"
        />
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row">
          <input
            type="text"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Cari nomor pembelian atau supplier..."
            className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 md:max-w-sm"
          />

          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500"
          >
            <option value="">Semua Status</option>
            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {STATUS_LABELS[item]}
              </option>
            ))}
          </select>

          <button
            onClick={loadPurchases}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-600 hover:bg-slate-50"
          >
            Muat Ulang
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-slate-50 text-xs uppercase text-slate-500">
              <tr>
                <th className="px-5 py-4">Nomor Pembelian</th>
                <th className="px-5 py-4">Supplier</th>
                <th className="px-5 py-4">Tanggal</th>
                <th className="px-5 py-4">Total</th>
                <th className="px-5 py-4">Status</th>
                <th className="px-5 py-4 text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-slate-500"
                  >
                    Memuat data pembelian...
                  </td>
                </tr>
              ) : purchases.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-slate-500"
                  >
                    Belum ada data pembelian.
                  </td>
                </tr>
              ) : (
                purchases.map((purchase) => (
                  <tr
                    key={purchase.id}
                    className="hover:bg-slate-50"
                  >
                    <td className="px-5 py-4 font-semibold text-slate-800">
                      {purchase.purchase_number}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {purchase.supplier_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-slate-600">
                      {dateFormat(purchase.purchase_date)}
                    </td>

                    <td className="px-5 py-4 font-medium text-slate-800">
                      {currency(purchase.total)}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={purchase.status} />
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => openDetail(purchase.id)}
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                        >
                          Detail
                        </button>

                      
                        {purchase.status === "ORDERED" && (
                          <>
                            <button
                              onClick={() => openEditForm(purchase.id)}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100"
                            >
                              Edit
                            </button>
                            <button
                              onClick={() => setConfirmCancel(purchase)}
                              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50"
                            >
                              Batalkan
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
        <div className="flex flex-col justify-between gap-3 border-t border-slate-200 px-5 py-4 text-sm sm:flex-row sm:items-center">
          <p className="text-slate-500">
            Total {pagination.total} pembelian
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((prev) => prev - 1)}
              className="rounded-lg border border-slate-200 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-slate-600">
              {page} / {pagination.totalPages}
            </span>

            <button
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((prev) => prev + 1)}
              className="rounded-lg border border-slate-200 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* Create Modal */}
      {showForm && (
        <Modal
          title="Tambah Pembelian"
          onClose={() => !submitting && setShowForm(false)}
          wide
        >
          <form onSubmit={createPurchase} className="space-y-5">
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="Supplier">
                <select
                  required
                  value={form.supplier_id}
                  onChange={(event) =>
                    updateForm("supplier_id", event.target.value)
                  }
                  className="form-input"
                >
                  <option value="">Pilih Supplier</option>
                  {suppliers.map((supplier) => (
                    <option key={supplier.id} value={supplier.id}>
                      {supplier.name}
                    </option>
                  ))}
                </select>
              </FormField>

              <FormField label="Tanggal Pembelian">
                <input
                  required
                  type="date"
                  value={form.purchase_date}
                  onChange={(event) =>
                    updateForm("purchase_date", event.target.value)
                  }
                  className="form-input"
                />
              </FormField>
            </div>

            <div>
              <div className="mb-3 flex items-center justify-between">
                <h3 className="font-semibold text-slate-800">
                  Daftar Produk
                </h3>

                <button
                  type="button"
                  onClick={addItem}
                  className="text-sm font-semibold text-blue-600 hover:text-blue-700"
                >
                  + Tambah Produk
                </button>
              </div>

              <div className="space-y-3">
                {form.items.map((item, index) => (
                  <div
                    key={index}
                    className="grid gap-3 rounded-xl border border-slate-200 p-3 md:grid-cols-[2fr_1fr_1fr_auto]"
                  >
                    <FormField label="Produk">
                      <select
                        required
                        value={item.product_id}
                        onChange={(event) =>
                          updateItem(index, "product_id", event.target.value)
                        }
                        className="form-input"
                      >
                        <option value="">Pilih Produk</option>
                        {products.map((product) => (
                          <option
                            key={product.id}
                            value={product.id}
                            disabled={form.items.some(
                              (other, otherIndex) =>
                                otherIndex !== index &&
                                other.product_id === product.id
                            )}
                          >
                            {product.sku} - {product.name}
                          </option>
                        ))}
                      </select>
                    </FormField>

                    <FormField label="Jumlah">
                      <input
                        required
                        type="number"
                        min="1"
                        step="1"
                        value={item.quantity}
                        onChange={(event) =>
                          updateItem(index, "quantity", event.target.value)
                        }
                        className="form-input"
                      />
                    </FormField>

                    <FormField label="Harga Satuan">
                      <input
                        required
                        type="number"
                        min="0"
                        value={item.unit_cost}
                        onChange={(event) =>
                          updateItem(index, "unit_cost", event.target.value)
                        }
                        className="form-input"
                      />
                    </FormField>

                    <div className="flex items-end">
                      <button
                        type="button"
                        disabled={form.items.length === 1}
                        onClick={() => removeItem(index)}
                        className="w-full rounded-lg border border-red-200 px-3 py-2 text-sm text-red-600 hover:bg-red-50 disabled:opacity-30 md:w-auto"
                      >
                        Hapus
                      </button>
                    </div>

                    <div className="md:col-span-4">
                      <p className="text-right text-xs text-slate-500">
                        Subtotal:{" "}
                        <span className="font-semibold text-slate-700">
                          {currency(
                            Number(item.quantity) * Number(item.unit_cost)
                          )}
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="Diskon (Rp)">
                <input
                  type="number"
                  min="0"
                  value={form.discount}
                  onChange={(event) =>
                    updateForm("discount", event.target.value)
                  }
                  className="form-input"
                />
              </FormField>

              <FormField label="Pajak (Rp)">
                <input
                  type="number"
                  min="0"
                  value={form.tax}
                  onChange={(event) =>
                    updateForm("tax", event.target.value)
                  }
                  className="form-input"
                />
              </FormField>
            </div>

            <FormField label="Catatan">
              <textarea
                rows="3"
                value={form.notes}
                onChange={(event) =>
                  updateForm("notes", event.target.value)
                }
                placeholder="Catatan pembelian (opsional)"
                className="form-input"
              />
            </FormField>

            <div className="rounded-xl bg-slate-50 p-4">
              <div className="flex justify-between text-sm text-slate-600">
                <span>Subtotal</span>
                <span>{currency(subtotal)}</span>
              </div>

              <div className="mt-2 flex justify-between text-sm text-slate-600">
                <span>Diskon</span>
                <span>- {currency(form.discount)}</span>
              </div>

              <div className="mt-2 flex justify-between text-sm text-slate-600">
                <span>Pajak</span>
                <span>{currency(form.tax)}</span>
              </div>

              <div className="mt-3 flex justify-between border-t border-slate-200 pt-3 font-bold text-slate-800">
                <span>Total Pembelian</span>
                <span>{currency(total)}</span>
              </div>
            </div>

            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={() => setShowForm(false)}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600"
              >
                Batal
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Simpan Pembelian"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Detail Modal */}
      {(selectedPurchase || detailLoading) && (
        <Modal
          title="Detail Pembelian"
          onClose={() => setSelectedPurchase(null)}
          wide
        >
          {detailLoading ? (
            <p className="py-10 text-center text-slate-500">
              Memuat detail pembelian...
            </p>
          ) : selectedPurchase ? (
            <div className="space-y-5">
              <div className="grid gap-4 rounded-xl bg-slate-50 p-4 sm:grid-cols-2">
                <Info label="Nomor Pembelian">
                  {selectedPurchase.purchase_number}
                </Info>

                <Info label="Supplier">
                  {selectedPurchase.supplier_name || "-"}
                </Info>

                <Info label="Tanggal">
                  {dateFormat(selectedPurchase.purchase_date)}
                </Info>

                <Info label="Status">
                  <StatusBadge status={selectedPurchase.status} />
                </Info>
              </div>

              <div>
                <h3 className="mb-3 font-semibold text-slate-800">
                  Produk yang Dibeli
                </h3>

                <div className="overflow-x-auto rounded-xl border border-slate-200">
                  <table className="w-full min-w-[550px] text-sm">
                    <thead className="bg-slate-50 text-slate-500">
                      <tr>
                        <th className="px-4 py-3 text-left">Produk</th>
                        <th className="px-4 py-3 text-right">Jumlah</th>
                        <th className="px-4 py-3 text-right">Harga</th>
                        <th className="px-4 py-3 text-right">Subtotal</th>
                      </tr>
                    </thead>

                    <tbody className="divide-y divide-slate-100">
                      {(selectedPurchase.items || []).map((item) => (
                        <tr key={item.id}>
                          <td className="px-4 py-3 text-slate-700">
                            {item.product_name || item.name}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {item.quantity}
                          </td>
                          <td className="px-4 py-3 text-right">
                            {currency(item.unit_cost)}
                          </td>
                          <td className="px-4 py-3 text-right font-medium">
                            {currency(item.subtotal)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="ml-auto max-w-sm space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
                <div className="flex justify-between text-slate-600">
                  <span>Subtotal</span>
                  <span>{currency(selectedPurchase.subtotal)}</span>
                </div>

                <div className="flex justify-between text-slate-600">
                  <span>Diskon</span>
                  <span>- {currency(selectedPurchase.discount)}</span>
                </div>

                <div className="flex justify-between text-slate-600">
                  <span>Pajak</span>
                  <span>{currency(selectedPurchase.tax)}</span>
                </div>

                <div className="flex justify-between border-t border-slate-200 pt-3 font-bold text-slate-800">
                  <span>Total</span>
                  <span>{currency(selectedPurchase.total)}</span>
                </div>
              </div>

              {selectedPurchase.notes && (
                <div>
                  <p className="text-xs font-semibold uppercase text-slate-400">
                    Catatan
                  </p>
                  <p className="mt-1 text-sm text-slate-600">
                    {selectedPurchase.notes}
                  </p>
                </div>
              )}

              <div className="flex justify-end">
                <button
                  onClick={() => setSelectedPurchase(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : null}
        </Modal>
      )}

      {/* Cancel Confirmation */}
      {confirmCancel && (
        <Modal
          title="Batalkan Pembelian?"
          onClose={() => !submitting && setConfirmCancel(null)}
        >
          <p className="text-sm leading-6 text-slate-600">
            Apakah kamu yakin ingin membatalkan pembelian{" "}
            <strong>{confirmCancel.purchase_number}</strong>?
            Tindakan ini tidak dapat dibatalkan.
          </p>

          <div className="mt-6 flex justify-end gap-3">
            <button
              disabled={submitting}
              onClick={() => setConfirmCancel(null)}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600"
            >
              Kembali
            </button>

            <button
              disabled={submitting}
              onClick={cancelPurchase}
              className="rounded-xl bg-red-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-red-700 disabled:opacity-50"
            >
              {submitting ? "Memproses..." : "Ya, Batalkan"}
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function SummaryCard({ title, value, description }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{title}</p>
      <p className="mt-2 text-2xl font-bold text-slate-800">
        {value}
      </p>
      <p className="mt-1 text-xs text-slate-400">{description}</p>
    </div>
  );
}

function StatusBadge({ status }) {
  return (
    <span
      className={`inline-flex rounded-full px-2.5 py-1 text-xs font-semibold ${
        STATUS_STYLES[status] || "bg-slate-100 text-slate-600"
      }`}
    >
      {STATUS_LABELS[status] || status || "-"}
    </span>
  );
}

function Modal({ title, onClose, children, wide = false }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-5 shadow-xl ${
          wide ? "max-w-4xl" : "max-w-md"
        }`}
      >
        <div className="mb-5 flex items-center justify-between">
          <h2 className="text-lg font-bold text-slate-800">{title}</h2>
          <button
            onClick={onClose}
            className="rounded-lg px-2 py-1 text-xl text-slate-400 hover:bg-slate-100"
          >
            ×
          </button>
        </div>

        {children}
      </div>
    </div>
  );
}

function FormField({ label, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">{label}</span>
      {children}
    </label>
  );
}

function Info({ label, children }) {
  return (
    <div>
      <p className="text-xs text-slate-400">{label}</p>
      <div className="mt-1 text-sm font-medium text-slate-700">
        {children}
      </div>
    </div>
  );
}
