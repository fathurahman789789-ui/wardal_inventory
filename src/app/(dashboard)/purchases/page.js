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

  const date = new Date(value);

  if (Number.isNaN(date.getTime())) return "-";

  return date.toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
};

const getLocalDate = () => {
  const date = new Date();
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
};

const emptyForm = () => ({
  supplier_id: "",
  purchase_date: getLocalDate(),
  discount: "0",
  tax: "0",
  notes: "",
  items: [
    {
      product_id: "",
      quantity: "1",
      unit_cost: "0",
    },
  ],
});

export default function PurchasesPage() {
  const [purchases, setPurchases] = useState([]);
  const [suppliers, setSuppliers] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [masterLoading, setMasterLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");

  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [status, setStatus] = useState("");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
  });

  const [showForm, setShowForm] = useState(false);
  const [formMode, setFormMode] = useState("create");
  const [editingId, setEditingId] = useState(null);

  const [selectedPurchase, setSelectedPurchase] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const [confirmCancel, setConfirmCancel] = useState(null);
  const [form, setForm] = useState(emptyForm());

  // Alert modal untuk validasi dan error API
  const [formAlert, setFormAlert] = useState({
    open: false,
    title: "Periksa Kembali Data",
    message: "",
  });

  const showFormAlert = (
    message,
    title = "Periksa Kembali Data"
  ) => {
    setFormAlert({
      open: true,
      title,
      message,
    });
  };

  const closeFormAlert = () => {
    setFormAlert({
      open: false,
      title: "Periksa Kembali Data",
      message: "",
    });
  };

  // Debounce pencarian
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(search.trim());
      setPage(1);
    }, 400);

    return () => clearTimeout(timer);
  }, [search]);

  // Mengambil daftar pembelian
  const loadPurchases = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (debouncedSearch) {
        params.set("search", debouncedSearch);
      }

      if (status) {
        params.set("status", status);
      }

      const response = await fetch(`/api/purchases?${params}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data pembelian."
        );
      }

      setPurchases(result.data || []);

      setPagination({
        total: Number(result.pagination?.total || 0),
        totalPages: Math.max(
          1,
          Number(result.pagination?.totalPages || 1)
        ),
      });
    } catch (err) {
      setError(err.message);
      setPurchases([]);
    } finally {
      setLoading(false);
    }
  }, [page, debouncedSearch, status]);

  // Mengambil supplier dan produk aktif
  const loadMasterData = useCallback(async () => {
    setMasterLoading(true);

    try {
      const [supplierResponse, productResponse] = await Promise.all([
        fetch("/api/suppliers?page=1&limit=100"),
        fetch("/api/products?page=1&limit=100&status=active"),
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
    } finally {
      setMasterLoading(false);
    }
  }, []);

  useEffect(() => {
    loadMasterData();
  }, [loadMasterData]);

  useEffect(() => {
    loadPurchases();
  }, [loadPurchases]);

  // Statistik berdasarkan data yang sedang ditampilkan
  const summary = useMemo(
    () => ({
      total: pagination.total,
      ordered: purchases.filter(
        (item) => item.status === "ORDERED"
      ).length,
      partiallyReceived: purchases.filter(
        (item) => item.status === "PARTIALLY_RECEIVED"
      ).length,
      received: purchases.filter(
        (item) => item.status === "RECEIVED"
      ).length,
    }),
    [purchases, pagination.total]
  );

  // Perhitungan subtotal
  const subtotal = useMemo(() => {
    return form.items.reduce((total, item) => {
      return (
        total +
        (Number(item.quantity) || 0) *
          (Number(item.unit_cost) || 0)
      );
    }, 0);
  }, [form.items]);

  // Perhitungan total
  const total = useMemo(() => {
    return (
      subtotal -
      (Number(form.discount) || 0) +
      (Number(form.tax) || 0)
    );
  }, [subtotal, form.discount, form.tax]);

  // Mengubah field form
  const updateForm = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  // Mengubah item produk
  const updateItem = (index, field, value) => {
    setForm((prev) => {
      const items = [...prev.items];

      items[index] = {
        ...items[index],
        [field]: value,
      };

      if (field === "product_id") {
        const product = products.find(
          (item) => item.id === value
        );

        items[index].unit_cost = String(
          product?.purchase_price ?? 0
        );
      }

      return {
        ...prev,
        items,
      };
    });
  };

  // Menambah item
  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...prev.items,
        {
          product_id: "",
          quantity: "1",
          unit_cost: "0",
        },
      ],
    }));
  };

  // Menghapus item
  const removeItem = (index) => {
    setForm((prev) => ({
      ...prev,
      items: prev.items.filter(
        (_, itemIndex) => itemIndex !== index
      ),
    }));
  };

  // Membuka form tambah
  const openCreateForm = () => {
    setError("");
    setEditingId(null);
    setFormMode("create");
    setForm(emptyForm());
    setShowForm(true);
  };

  // Membuka form edit
  const openEditForm = async (purchaseId) => {
    setError("");
    setSubmitting(true);

    try {
      const response = await fetch(
        `/api/purchases/${purchaseId}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data pembelian."
        );
      }

      const purchase = result.data;

      if (purchase.status !== "ORDERED") {
        throw new Error(
          "Hanya pembelian berstatus ORDERED yang dapat diedit."
        );
      }

      setForm({
        supplier_id: purchase.supplier_id,
        purchase_date: String(
          purchase.purchase_date
        ).slice(0, 10),
        discount: String(purchase.discount || 0),
        tax: String(purchase.tax || 0),
        notes: purchase.notes || "",
        items: (purchase.items || []).map((item) => ({
          product_id: item.product_id,
          quantity: String(item.quantity),
          unit_cost: String(item.unit_cost),
        })),
      });

      setEditingId(purchase.id);
      setFormMode("edit");
      setShowForm(true);
    } catch (err) {
      showFormAlert(
        err.message,
        "Gagal Membuka Pembelian"
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Menutup form
  const closeForm = () => {
    if (submitting) return;

    setShowForm(false);
    setEditingId(null);
    setFormMode("create");
    setForm(emptyForm());
  };

  // Validasi form sebelum dikirim ke API
  const validatePurchaseForm = () => {
    if (!form.supplier_id) {
      showFormAlert("Pilih supplier terlebih dahulu.");
      return false;
    }

    const selectedSupplier = suppliers.find(
      (supplier) => supplier.id === form.supplier_id
    );

    if (!selectedSupplier) {
      showFormAlert(
        "Supplier yang dipilih tidak ditemukan atau sudah tidak aktif."
      );
      return false;
    }

    if (!form.purchase_date) {
      showFormAlert("Tanggal pembelian wajib diisi.");
      return false;
    }

    const selectedDate = new Date(
      `${form.purchase_date}T00:00:00`
    );

    if (Number.isNaN(selectedDate.getTime())) {
      showFormAlert("Format tanggal pembelian tidak valid.");
      return false;
    }

    if (!form.items.length) {
      showFormAlert("Tambahkan minimal satu produk.");
      return false;
    }

    const hasInvalidItem = form.items.some((item) => {
      const quantity = Number(item.quantity);
      const unitCost = Number(item.unit_cost);

      const selectedProduct = products.find(
        (product) => product.id === item.product_id
      );

      return (
        !item.product_id ||
        !selectedProduct ||
        !Number.isSafeInteger(quantity) ||
        quantity <= 0 ||
        !Number.isFinite(unitCost) ||
        unitCost < 0
      );
    });

    if (hasInvalidItem) {
      showFormAlert(
        "Periksa kembali produk, jumlah, dan harga pembelian. Pastikan produk masih aktif, jumlah berupa bilangan bulat lebih dari 0, dan harga tidak negatif."
      );
      return false;
    }

    const productIds = form.items.map(
      (item) => item.product_id
    );

    if (new Set(productIds).size !== productIds.length) {
      showFormAlert(
        "Produk yang sama tidak boleh dimasukkan dua kali. Silakan gabungkan jumlahnya pada satu baris produk."
      );
      return false;
    }

    const discount = Number(form.discount);
    const tax = Number(form.tax);

    if (
      !Number.isFinite(discount) ||
      !Number.isFinite(tax) ||
      discount < 0 ||
      tax < 0
    ) {
      showFormAlert(
        "Diskon dan pajak harus berupa angka yang valid dan tidak boleh negatif."
      );
      return false;
    }

    if (discount > subtotal) {
      showFormAlert(
        "Diskon tidak boleh lebih besar daripada subtotal pembelian."
      );
      return false;
    }

    if (form.notes.length > 1000) {
      showFormAlert("Catatan maksimal 1000 karakter.");
      return false;
    }

    return true;
  };

  // Simpan Purchase baru atau perubahan Purchase
  const submitPurchase = async (event) => {
    event.preventDefault();

    if (submitting) return;

    if (!validatePurchaseForm()) return;

    setSubmitting(true);

    try {
      const isEdit = formMode === "edit";

      const payload = {
        supplier_id: form.supplier_id,
        purchase_date: form.purchase_date,
        discount: Number(form.discount),
        tax: Number(form.tax),
        notes: form.notes.trim(),
        items: form.items.map((item) => ({
          product_id: item.product_id,
          quantity: Number(item.quantity),
          unit_cost: Number(item.unit_cost),
        })),
      };

      const response = await fetch(
        isEdit
          ? `/api/purchases/${editingId}`
          : "/api/purchases",
        {
          method: isEdit ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message ||
            (isEdit
              ? "Gagal memperbarui pembelian."
              : "Gagal membuat pembelian.")
        );
      }

      const updatedId = editingId;

      setShowForm(false);
      setEditingId(null);
      setFormMode("create");
      setForm(emptyForm());

      await loadPurchases();

      if (selectedPurchase?.id === updatedId) {
        await openDetail(updatedId);
      }
    } catch (err) {
      showFormAlert(
        err.message,
        formMode === "edit"
          ? "Gagal Memperbarui Pembelian"
          : "Gagal Membuat Pembelian"
      );
    } finally {
      setSubmitting(false);
    }
  };

  // Detail Purchase
  const openDetail = async (purchaseId) => {
    setSelectedPurchase(null);
    setDetailLoading(true);
    setError("");

    try {
      const response = await fetch(
        `/api/purchases/${purchaseId}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil detail pembelian."
        );
      }

      setSelectedPurchase(result.data);
    } catch (err) {
      showFormAlert(
        err.message,
        "Gagal Memuat Detail Pembelian"
      );
    } finally {
      setDetailLoading(false);
    }
  };

  // Membatalkan Purchase
  const cancelPurchase = async () => {
    if (!confirmCancel || submitting) return;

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
        throw new Error(
          result.message || "Gagal membatalkan pembelian."
        );
      }

      setConfirmCancel(null);
      setSelectedPurchase(null);

      await loadPurchases();
    } catch (err) {
      showFormAlert(
        err.message,
        "Gagal Membatalkan Pembelian"
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* HEADER */}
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
          disabled={masterLoading}
          className="rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50 hover:cursor-pointer"
        >
          + Tambah Pembelian
        </button>
      </div>

      {/* ERROR PEMUATAN HALAMAN */}
      {error && (
        <div className="flex items-start justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>

          <button
            onClick={() => setError("")}
            className="font-semibold"
          >
            Tutup
          </button>
        </div>
      )}

      {/* SUMMARY */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <SummaryCard
          title="Total Pembelian"
          value={summary.total}
          description="Seluruh hasil pencarian"
        />

        <SummaryCard
          title="Dipesan"
          value={summary.ordered}
          description="Pada halaman ini"
        />

        <SummaryCard
          title="Sebagian Diterima"
          value={summary.partiallyReceived}
          description="Pada halaman ini"
        />

        <SummaryCard
          title="Diterima"
          value={summary.received}
          description="Pada halaman ini"
        />
      </div>

      {/* TABLE */}
      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white">

        {/* FILTER */}
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 md:flex-row">
          <input
            type="text"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="Cari nomor pembelian atau supplier..."
            className="w-full rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 md:max-w-sm"
          />

          <select
            value={status}
            onChange={(event) => {
              setStatus(event.target.value);
              setPage(1);
            }}
            className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm outline-none focus:border-blue-500 hover:cursor-pointer"
          >
            <option value="">Semua Status</option>

            {STATUSES.map((item) => (
              <option key={item} value={item}>
                {STATUS_LABELS[item]}
              </option>
            ))}
          </select>
        </div>

        {/* DATA TABLE */}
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
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-500">
                    Memuat data pembelian...
                  </td>
                </tr>
              ) : purchases.length === 0 ? (
                <tr>
                  <td colSpan="6" className="px-5 py-12 text-center text-slate-500">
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
                          className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:cursor-pointer"
                        >
                          Detail
                        </button>

                        {purchase.status === "ORDERED" && (
                          <>
                            <button
                              onClick={() => openEditForm(purchase.id)}
                              disabled={submitting}
                              className="rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:cursor-pointer disabled:opacity-50"
                            >
                              Edit
                            </button>

                            <button
                              onClick={() => setConfirmCancel(purchase)}
                              disabled={submitting}
                              className="rounded-lg border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 hover:cursor-pointer disabled:opacity-50"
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

        {/* PAGINATION */}
        <div className="flex flex-col justify-between gap-3 border-t border-slate-200 px-5 py-4 text-sm sm:flex-row sm:items-center">
          <p className="text-slate-500">
            Total {pagination.total} pembelian
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((prev) => prev - 1)}
              className="rounded-lg border border-slate-200 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-slate-600">
              {page} / {pagination.totalPages}
            </span>

            <button
              disabled={page >= pagination.totalPages || loading}
              onClick={() => setPage((prev) => prev + 1)}
              className="rounded-lg border border-slate-200 px-3 py-2 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* FORM MODAL */}
      {showForm && (
        <Modal
          title={
            formMode === "edit"
              ? "Edit Pembelian"
              : "Tambah Pembelian"
          }
          onClose={closeForm}
          wide
        >
          <form onSubmit={submitPurchase} className="space-y-5">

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

            {/* PRODUCT ITEMS */}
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
                          updateItem(
                            index,
                            "product_id",
                            event.target.value
                          )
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
                          updateItem(
                            index,
                            "quantity",
                            event.target.value
                          )
                        }
                        className="form-input"
                      />
                    </FormField>

                    <FormField label="Harga Satuan">
                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        value={item.unit_cost}
                        onChange={(event) =>
                          updateItem(
                            index,
                            "unit_cost",
                            event.target.value
                          )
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
                            Number(item.quantity) *
                              Number(item.unit_cost)
                          )}
                        </span>
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* DISCOUNT AND TAX */}
            <div className="grid gap-4 md:grid-cols-2">
              <FormField label="Diskon (Rp)">
                <input
                  type="number"
                  min="0"
                  step="0.01"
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
                  step="0.01"
                  value={form.tax}
                  onChange={(event) =>
                    updateForm("tax", event.target.value)
                  }
                  className="form-input"
                />
              </FormField>
            </div>

            {/* NOTES */}
            <FormField label="Catatan">
              <textarea
                rows="3"
                maxLength={1000}
                value={form.notes}
                onChange={(event) =>
                  updateForm("notes", event.target.value)
                }
                placeholder="Catatan pembelian (opsional)"
                className="form-input"
              />
            </FormField>

            {/* TOTAL */}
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

            <div className="rounded-xl border border-blue-200 bg-blue-50 p-3 text-sm text-blue-700">
              Pembelian yang dibuat belum menambah stok produk.
              Stok akan bertambah setelah barang dicatat melalui
              modul Good Receipts.
            </div>

            {/* FORM BUTTONS */}
            <div className="flex justify-end gap-3">
              <button
                type="button"
                disabled={submitting}
                onClick={closeForm}
                className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                type="submit"
                disabled={submitting || masterLoading}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
              >
                {submitting
                  ? "Menyimpan..."
                  : formMode === "edit"
                    ? "Simpan Perubahan"
                    : "Simpan Pembelian"}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* DETAIL MODAL */}
      {(selectedPurchase || detailLoading) && (
        <Modal
          title="Detail Pembelian"
          onClose={() => {
            if (!detailLoading) setSelectedPurchase(null);
          }}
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

                <Info label="Dibuat Oleh">
                  {selectedPurchase.created_by_name || "-"}
                </Info>

                <Info label="Kontak Supplier">
                  {selectedPurchase.supplier_phone || "-"}
                </Info>
              </div>

              {/* ITEMS */}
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
                            <p className="font-medium">
                              {item.product_name || item.name}
                            </p>
                            <p className="text-xs text-slate-400">
                              {item.sku || "-"}
                            </p>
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

              {/* TOTAL */}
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

              <div className="flex justify-end gap-3">
                {selectedPurchase.status === "ORDERED" && (
                  <button
                    onClick={() => {
                      const id = selectedPurchase.id;
                      setSelectedPurchase(null);
                      openEditForm(id);
                    }}
                    className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 hover:bg-slate-50"
                  >
                    Edit Pembelian
                  </button>
                )}

                <button
                  onClick={() => setSelectedPurchase(null)}
                  className="rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-semibold text-slate-600 cursor-pointer"
                >
                  Tutup
                </button>
              </div>
            </div>
          ) : null}
        </Modal>
      )}

      {/* CANCEL CONFIRMATION */}
      {confirmCancel && (
        <Modal
          title="Batalkan Pembelian?"
          onClose={() => {
            if (!submitting) setConfirmCancel(null);
          }}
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

      {/* ALERT MODAL */}
      {formAlert.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-slate-900/60 p-4">
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <span className="text-2xl font-bold">!</span>
            </div>

            <h2 className="text-lg font-bold text-slate-800">
              {formAlert.title}
            </h2>

            <p className="mt-2 text-sm leading-6 text-slate-600">
              {formAlert.message}
            </p>

            <div className="mt-6 flex justify-end">
              <button
                onClick={closeFormAlert}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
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
          border: 1px solid #cbd5e1;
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
          background: #f1f5f9;
          cursor: not-allowed;
        }
      `}</style>
    </div>
  );
}

// SUMMARY CARD
function SummaryCard({ title, value, description }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-5">
      <p className="text-sm text-slate-500">{title}</p>

      <p className="mt-2 text-2xl font-bold text-slate-800">
        {value}
      </p>

      <p className="mt-1 text-xs text-slate-400">
        {description}
      </p>
    </div>
  );
}

// STATUS BADGE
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

// MODAL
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
          <h2 className="text-lg font-bold text-slate-800">
            {title}
          </h2>

          <button
            type="button"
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

// FORM FIELD
function FormField({ label, children }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-slate-700">
        {label}
      </span>

      {children}
    </label>
  );
}

// INFO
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
