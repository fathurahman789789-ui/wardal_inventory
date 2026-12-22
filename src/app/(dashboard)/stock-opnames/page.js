
"use client";

import { useCallback, useEffect, useState } from "react";

const today = new Date().toLocaleDateString("en-CA");

const initialForm = {
  opname_date: today,
  notes: "",
  items: [],
};

function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value || 0));
}

function formatDate(value) {
  if (!value) return "-";

  return new Date(value).toLocaleDateString("id-ID", {
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function getDifferenceColor(value) {
  if (Number(value) > 0) return "text-green-600";
  if (Number(value) < 0) return "text-red-600";
  return "text-gray-600";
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

function StatusBadge({ status }) {
  const completed = status === "COMPLETED";

  return (
    <span
      className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
        completed
          ? "bg-green-100 text-green-700"
          : "bg-amber-100 text-amber-700"
      }`}
    >
      {completed ? "Selesai" : "Draft"}
    </span>
  );
}

export default function StockOpnamesPage() {
  const [opnames, setOpnames] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    total: 0,
    totalPages: 1,
  });

  const [showForm, setShowForm] = useState(false);
  const [form, setForm] = useState(initialForm);

  const [productSearch, setProductSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState("");

  const [selectedOpname, setSelectedOpname] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);

  const [confirmAction, setConfirmAction] = useState(null);

  const fetchOpnames = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) params.set("search", search.trim());
      if (statusFilter) params.set("status", statusFilter);
      if (startDate) params.set("start_date", startDate);
      if (endDate) params.set("end_date", endDate);

      const response = await fetch(`/api/stock-opnames?${params}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data stock opname.");
      }

      setOpnames(result.data || []);
      setPagination(
        result.pagination || { total: 0, totalPages: 1 }
      );
    } catch (err) {
      setError(err.message);
      setOpnames([]);
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter, startDate, endDate]);

  const fetchProducts = useCallback(async () => {
    try {
      const response = await fetch("/api/products?limit=100");
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil data produk.");
      }

      const list = Array.isArray(result.data) ? result.data : [];

      setProducts(list.filter((product) => product.is_active));
    } catch (err) {
      setError(err.message);
    }
  }, []);

  useEffect(() => {
    fetchOpnames();
  }, [fetchOpnames]);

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
      setError("Produk tersebut sudah ditambahkan.");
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
          system_stock: Number(product.stock_quantity),
          physical_stock: Number(product.stock_quantity),
        },
      ],
    }));

    setSelectedProduct("");
    setProductSearch("");
  }

  function updatePhysicalStock(productId, value) {
    setForm((prev) => ({
      ...prev,
      items: prev.items.map((item) =>
        item.product_id === productId
          ? {
              ...item,
              physical_stock: value,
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
    if (form.items.length === 0) {
      setError("Tambahkan minimal satu produk.");
      return false;
    }

    for (const item of form.items) {
      const physicalStock = Number(item.physical_stock);

      if (
        !Number.isSafeInteger(physicalStock) ||
        physicalStock < 0
      ) {
        setError(
          `Stok fisik ${item.name} harus berupa bilangan bulat minimal 0.`
        );
        return false;
      }
    }

    return true;
  }

  async function createOpname() {
    if (!validateForm()) {
      setConfirmAction(null);
      return;
    }

    setSaving(true);
    setError("");

    try {
      const payload = {
        opname_date: form.opname_date || undefined,
        notes: form.notes.trim(),
        items: form.items.map((item) => ({
          product_id: item.product_id,
          physical_stock: Number(item.physical_stock),
        })),
      };

      const response = await fetch("/api/stock-opnames", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify(payload),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal membuat draft stock opname."
        );
      }

      closeForm();
      setConfirmAction(null);
      setSuccess("Draft stock opname berhasil dibuat.");

      await fetchOpnames();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err.message);
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  }

  async function openDetail(opnameId) {
    setLoadingDetail(true);
    setSelectedOpname(null);

    try {
      const response = await fetch(
        `/api/stock-opnames/${opnameId}`
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil detail stock opname."
        );
      }

      setSelectedOpname(result.data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingDetail(false);
    }
  }

  async function completeOpname(opnameId) {
    setSaving(true);
    setError("");

    try {
      const response = await fetch(
        `/api/stock-opnames/${opnameId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            status: "COMPLETED",
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal menyelesaikan stock opname."
        );
      }

      setConfirmAction(null);
      setSelectedOpname(null);
      setSuccess("Stock opname berhasil diselesaikan. Stok telah disesuaikan.");

      await Promise.all([
        fetchOpnames(),
        fetchProducts(),
      ]);

      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err.message);
      setConfirmAction(null);

      // Ambil ulang detail agar pengguna melihat data terbaru.
      await openDetail(opnameId);
    } finally {
      setSaving(false);
    }
  }

  async function deleteOpname(opnameId) {
    setSaving(true);
    setError("");

    try {
      const response = await fetch(
        `/api/stock-opnames/${opnameId}`,
        {
          method: "DELETE",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal menghapus draft stock opname."
        );
      }

      setConfirmAction(null);
      setSelectedOpname(null);
      setSuccess("Draft stock opname berhasil dihapus.");

      await fetchOpnames();
      setTimeout(() => setSuccess(""), 4000);
    } catch (err) {
      setError(err.message);
      setConfirmAction(null);
    } finally {
      setSaving(false);
    }
  }

  const filteredProducts = products.filter((product) => {
    const keyword = productSearch.toLowerCase();

    return (
      product.name?.toLowerCase().includes(keyword) ||
      product.sku?.toLowerCase().includes(keyword)
    );
  });

  const draftCount = opnames.filter(
    (item) => item.status === "DRAFT"
  ).length;

  const completedCount = opnames.filter(
    (item) => item.status === "COMPLETED"
  ).length;

  const totalDifference = opnames.reduce(
    (total, item) => total + Number(item.total_difference || 0),
    0
  );

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-800">
            Stock Opnames
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Bandingkan stok fisik dengan stok yang tercatat di sistem.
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
          + Buat Stock Opname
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
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Total Opname</p>
          <p className="mt-2 text-2xl font-bold text-gray-800">
            {formatNumber(pagination.total)}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Draft (Halaman Ini)</p>
          <p className="mt-2 text-2xl font-bold text-amber-600">
            {formatNumber(draftCount)}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">Selesai (Halaman Ini)</p>
          <p className="mt-2 text-2xl font-bold text-green-600">
            {formatNumber(completedCount)}
          </p>
        </div>

        <div className="rounded-2xl border border-gray-200 bg-white p-5">
          <p className="text-sm text-gray-500">
            Total Selisih (Halaman Ini)
          </p>
          <p className={`mt-2 text-2xl font-bold ${getDifferenceColor(totalDifference)}`}>
            {totalDifference > 0 ? "+" : ""}
            {formatNumber(totalDifference)}
          </p>
        </div>
      </div>

      {/* FILTER */}
      <div className="rounded-2xl border border-gray-200 bg-white p-5">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-5">
          <div className="md:col-span-2">
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Cari Stock Opname
            </label>
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Nomor opname atau catatan..."
              className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Status
            </label>
            <select
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm"
            >
              <option value="">Semua Status</option>
              <option value="DRAFT">Draft</option>
              <option value="COMPLETED">Selesai</option>
            </select>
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
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm"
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
              className="w-full rounded-xl border border-gray-300 px-3 py-2.5 text-sm"
            />
          </div>
        </div>

        <div className="mt-4 flex justify-end">
          <button
            onClick={() => {
              setSearch("");
              setStatusFilter("");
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
            Riwayat Stock Opname
          </h2>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[950px] text-left text-sm">
            <thead className="bg-gray-50 text-gray-500">
              <tr>
                <th className="px-5 py-4 font-medium">No.</th>
                <th className="px-5 py-4 font-medium">Nomor Opname</th>
                <th className="px-5 py-4 font-medium">Tanggal</th>
                <th className="px-5 py-4 font-medium">Total Produk</th>
                <th className="px-5 py-4 font-medium">Total Selisih</th>
                <th className="px-5 py-4 font-medium">Status</th>
                <th className="px-5 py-4 font-medium">Dibuat Oleh</th>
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
              ) : opnames.length === 0 ? (
                <tr>
                  <td colSpan="8" className="px-5 py-12 text-center text-gray-500">
                    Belum ada data stock opname.
                  </td>
                </tr>
              ) : (
                opnames.map((opname, index) => (
                  <tr key={opname.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4 text-gray-500">
                      {(page - 1) * 10 + index + 1}
                    </td>

                    <td className="px-5 py-4 font-semibold text-blue-600">
                      {opname.opname_number}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(opname.opname_date)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatNumber(opname.total_products)}
                    </td>

                    <td className={`px-5 py-4 font-semibold ${getDifferenceColor(opname.total_difference)}`}>
                      {Number(opname.total_difference) > 0 ? "+" : ""}
                      {formatNumber(opname.total_difference)}
                    </td>

                    <td className="px-5 py-4">
                      <StatusBadge status={opname.status} />
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {opname.created_by_name || "-"}
                    </td>

                    <td className="px-5 py-4 text-center">
                      <button
                        onClick={() => openDetail(opname.id)}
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
            Total {formatNumber(pagination.total)} stock opname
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
          title="Buat Stock Opname"
          onClose={closeForm}
          width="max-w-4xl"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Tanggal Opname
                </label>
                <input
                  type="date"
                  value={form.opname_date}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      opname_date: e.target.value,
                    }))
                  }
                  className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Catatan
                </label>
                <input
                  type="text"
                  value={form.notes}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      notes: e.target.value,
                    }))
                  }
                  placeholder="Catatan opname (opsional)"
                  className="w-full rounded-xl border border-gray-300 px-4 py-2.5 text-sm"
                />
              </div>
            </div>

            {/* PRODUCT SELECTOR */}
            <div className="rounded-xl border border-gray-200 p-4">
              <h3 className="mb-3 font-semibold text-gray-800">
                Pilih Produk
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
                        {product.name} ({product.sku}) - Stok sistem: {formatNumber(product.stock_quantity)}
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

            {/* PRODUCT TABLE */}
            <div>
              <h3 className="mb-3 font-semibold text-gray-800">
                Perhitungan Stok Fisik
              </h3>

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Produk</th>
                      <th className="px-4 py-3">Stok Sistem</th>
                      <th className="px-4 py-3">Stok Fisik</th>
                      <th className="px-4 py-3">Selisih</th>
                      <th className="px-4 py-3 text-center">Aksi</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {form.items.length === 0 ? (
                      <tr>
                        <td colSpan="5" className="px-4 py-8 text-center text-gray-400">
                          Belum ada produk yang ditambahkan.
                        </td>
                      </tr>
                    ) : (
                      form.items.map((item) => {
                        const difference =
                          Number(item.physical_stock) - item.system_stock;

                        return (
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
                              {formatNumber(item.system_stock)} {item.unit}
                            </td>

                            <td className="px-4 py-3">
                              <input
                                type="number"
                                min="0"
                                step="1"
                                value={item.physical_stock}
                                onChange={(e) =>
                                  updatePhysicalStock(
                                    item.product_id,
                                    e.target.value
                                  )
                                }
                                className="w-24 rounded-lg border border-gray-300 px-3 py-2"
                              />
                            </td>

                            <td className={`px-4 py-3 font-semibold ${getDifferenceColor(difference)}`}>
                              {difference > 0 ? "+" : ""}
                              {formatNumber(difference)}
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
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              <p className="mt-2 text-xs text-gray-500">
                Selisih dihitung dari stok fisik dikurangi stok sistem.
                Nilai positif berarti stok fisik lebih banyak.
              </p>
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
                    setConfirmAction({ type: "CREATE" });
                  }
                }}
                className="rounded-xl bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Simpan sebagai Draft
              </button>
            </div>
          </div>
        </Modal>
      )}

      {/* DETAIL LOADING */}
      {loadingDetail && (
        <Modal
          title="Detail Stock Opname"
          onClose={() => setLoadingDetail(false)}
        >
          <div className="py-10 text-center text-gray-500">
            Memuat detail stock opname...
          </div>
        </Modal>
      )}

      {/* DETAIL */}
      {selectedOpname && (
        <Modal
          title="Detail Stock Opname"
          onClose={() => setSelectedOpname(null)}
          width="max-w-4xl"
        >
          <div className="space-y-5">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Nomor Opname</p>
                <p className="mt-1 font-bold text-blue-600">
                  {selectedOpname.opname_number}
                </p>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Tanggal Opname</p>
                <p className="mt-1 font-semibold text-gray-800">
                  {formatDate(selectedOpname.opname_date)}
                </p>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Status</p>
                <div className="mt-2">
                  <StatusBadge status={selectedOpname.status} />
                </div>
              </div>

              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-xs text-gray-500">Dibuat Oleh</p>
                <p className="mt-1 font-semibold text-gray-800">
                  {selectedOpname.created_by_name || "-"}
                </p>
              </div>
            </div>

            {selectedOpname.completed_by_name && (
              <div className="rounded-xl bg-green-50 p-4">
                <p className="text-xs text-green-700">Diselesaikan Oleh</p>
                <p className="mt-1 font-semibold text-green-800">
                  {selectedOpname.completed_by_name}
                </p>
              </div>
            )}

            <div>
              <h3 className="mb-3 font-semibold text-gray-800">
                Rincian Stok
              </h3>

              <div className="overflow-x-auto rounded-xl border border-gray-200">
                <table className="w-full min-w-[650px] text-left text-sm">
                  <thead className="bg-gray-50 text-gray-500">
                    <tr>
                      <th className="px-4 py-3">Produk</th>
                      <th className="px-4 py-3">Stok Sistem</th>
                      <th className="px-4 py-3">Stok Fisik</th>
                      <th className="px-4 py-3">Selisih</th>
                    </tr>
                  </thead>

                  <tbody className="divide-y divide-gray-100">
                    {selectedOpname.items?.map((item) => (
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
                          {formatNumber(item.system_stock)} {item.unit}
                        </td>

                        <td className="px-4 py-3 text-gray-600">
                          {formatNumber(item.physical_stock)} {item.unit}
                        </td>

                        <td className={`px-4 py-3 font-semibold ${getDifferenceColor(item.difference)}`}>
                          {Number(item.difference) > 0 ? "+" : ""}
                          {formatNumber(item.difference)} {item.unit}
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
                  {formatNumber(selectedOpname.total_products)}
                </p>
              </div>

              <div className="rounded-xl border border-gray-200 p-4">
                <p className="text-xs text-gray-500">Total Selisih</p>
                <p className={`mt-1 text-xl font-bold ${getDifferenceColor(selectedOpname.total_difference)}`}>
                  {Number(selectedOpname.total_difference) > 0 ? "+" : ""}
                  {formatNumber(selectedOpname.total_difference)}
                </p>
              </div>
            </div>

            {selectedOpname.notes && (
              <div className="rounded-xl bg-gray-50 p-4">
                <p className="text-sm font-semibold text-gray-700">
                  Catatan
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm text-gray-600">
                  {selectedOpname.notes}
                </p>
              </div>
            )}

            {selectedOpname.status === "DRAFT" && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
                <p className="text-sm text-amber-800">
                  Stock opname ini masih berupa draft. Stok sistem belum
                  disesuaikan. Selesaikan opname jika hasil perhitungan sudah
                  benar.
                </p>
              </div>
            )}

            <div className="flex flex-col-reverse justify-between gap-3 border-t pt-4 sm:flex-row">
              <div>
                {selectedOpname.status === "DRAFT" && (
                  <button
                    onClick={() =>
                      setConfirmAction({
                        type: "DELETE",
                        id: selectedOpname.id,
                      })
                    }
                    className="rounded-xl border border-red-200 px-4 py-2.5 text-sm font-semibold text-red-600 hover:bg-red-50"
                  >
                    Hapus Draft
                  </button>
                )}
              </div>

              <div className="flex flex-col-reverse gap-3 sm:flex-row">
                <button
                  onClick={() => setSelectedOpname(null)}
                  className="rounded-xl border border-gray-300 px-5 py-2.5 text-sm font-semibold text-gray-600 hover:bg-gray-50"
                >
                  Tutup
                </button>

                {selectedOpname.status === "DRAFT" && (
                  <button
                    onClick={() =>
                      setConfirmAction({
                        type: "COMPLETE",
                        id: selectedOpname.id,
                      })
                    }
                    className="rounded-xl bg-green-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-green-700"
                  >
                    Selesaikan Opname
                  </button>
                )}
              </div>
            </div>
          </div>
        </Modal>
      )}

      {/* CONFIRMATION */}
      {confirmAction && (
        <Modal
          title={
            confirmAction.type === "CREATE"
              ? "Konfirmasi Draft"
              : confirmAction.type === "COMPLETE"
                ? "Selesaikan Stock Opname"
                : "Hapus Draft Stock Opname"
          }
          onClose={() => !saving && setConfirmAction(null)}
          width="max-w-lg"
        >
          <div className="space-y-4">
            <div
              className={`rounded-xl border p-4 ${
                confirmAction.type === "DELETE"
                  ? "border-red-200 bg-red-50"
                  : "border-amber-200 bg-amber-50"
              }`}
            >
              <p className="text-sm text-gray-700">
                {confirmAction.type === "CREATE" &&
                  "Simpan hasil perhitungan ini sebagai draft? Stok sistem belum akan berubah."}

                {confirmAction.type === "COMPLETE" &&
                  "Apakah kamu yakin ingin menyelesaikan stock opname? Stok sistem akan disesuaikan mengikuti stok fisik."}

                {confirmAction.type === "DELETE" &&
                  "Apakah kamu yakin ingin menghapus draft stock opname ini? Tindakan ini tidak dapat dibatalkan."}
              </p>
            </div>

            <div className="flex justify-end gap-3 border-t pt-4">
              <button
                disabled={saving}
                onClick={() => setConfirmAction(null)}
                className="rounded-xl border border-gray-300 px-4 py-2.5 text-sm font-semibold text-gray-600"
              >
                Batal
              </button>

              <button
                disabled={saving}
                onClick={() => {
                  if (confirmAction.type === "CREATE") {
                    createOpname();
                  } else if (confirmAction.type === "COMPLETE") {
                    completeOpname(confirmAction.id);
                  } else if (confirmAction.type === "DELETE") {
                    deleteOpname(confirmAction.id);
                  }
                }}
                className={`rounded-xl px-5 py-2.5 text-sm font-semibold text-white disabled:opacity-50 ${
                  confirmAction.type === "DELETE"
                    ? "bg-red-600 hover:bg-red-700"
                    : confirmAction.type === "COMPLETE"
                      ? "bg-green-600 hover:bg-green-700"
                      : "bg-blue-600 hover:bg-blue-700"
                }`}
              >
                {saving
                  ? "Memproses..."
                  : confirmAction.type === "CREATE"
                    ? "Ya, Simpan Draft"
                    : confirmAction.type === "COMPLETE"
                      ? "Ya, Selesaikan"
                      : "Ya, Hapus"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
