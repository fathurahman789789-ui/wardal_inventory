"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const API_URL = "/api/stock-opnames";
const PRODUCT_API_URL = "/api/products";

const initialForm = {
  opname_date: new Date().toISOString().slice(0, 10),
  notes: "",
  items: [],
};

// Mengubah angka menjadi format angka Indonesia.
function formatNumber(value) {
  return new Intl.NumberFormat("id-ID").format(Number(value) || 0);
}

// Mengubah tanggal menjadi format tanggal Indonesia.
function formatDate(value) {
  if (!value) return "-";

  return new Date(`${value}`.slice(0, 10) + "T00:00:00").toLocaleDateString(
    "id-ID",
    {
      day: "2-digit",
      month: "long",
      year: "numeric",
    }
  );
}

// Menentukan warna berdasarkan nilai selisih stok.
function getDifferenceColor(value) {
  if (value > 0) return "text-green-600";
  if (value < 0) return "text-red-600";
  return "text-gray-600";
}

// Komponen untuk menampilkan statistik.
function StatCard({ title, value, description, color = "blue" }) {
  const colors = {
    blue: "bg-blue-50 text-blue-700",
    green: "bg-green-50 text-green-700",
    orange: "bg-orange-50 text-orange-700",
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-gray-500">{title}</p>
      <p className="mt-2 text-2xl font-bold text-gray-900">{value}</p>
      <p className="mt-1 text-xs text-gray-500">{description}</p>
      <span
        className={`mt-3 inline-block rounded-full px-3 py-1 text-xs font-medium ${colors[color]}`}
      >
        Stock Opname
      </span>
    </div>
  );
}

// Komponen untuk menampilkan informasi detail.
function DetailField({ label, value }) {
  return (
    <div>
      <p className="text-xs font-medium text-gray-500">{label}</p>
      <p className="mt-1 text-sm font-semibold text-gray-900">
        {value || "-"}
      </p>
    </div>
  );
}

// Komponen untuk menampilkan pesan kesalahan.
function AlertBox({ message }) {
  if (!message) return null;

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4">
      <div className="flex gap-3">
        <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-red-100 text-sm font-bold text-red-600">
          !
        </span>
        <p className="text-sm leading-6 text-red-700">{message}</p>
      </div>
    </div>
  );
}

export default function StockOpnamesPage() {
  const [opnames, setOpnames] = useState([]);
  const [products, setProducts] = useState([]);

  const [loading, setLoading] = useState(true);
  const [loadingProducts, setLoadingProducts] = useState(false);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [search, setSearch] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [showForm, setShowForm] = useState(false);
  const [showDetail, setShowDetail] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const [form, setForm] = useState(initialForm);
  const [selectedProduct, setSelectedProduct] = useState("");
  const [productSearch, setProductSearch] = useState("");

  const [selectedOpname, setSelectedOpname] = useState(null);
  const [detail, setDetail] = useState(null);

  const [formError, setFormError] = useState("");
  const [actionError, setActionError] = useState("");
  const [detailError, setDetailError] = useState("");
  const [success, setSuccess] = useState("");

  // Mengambil daftar stock opname dari API.
  const fetchOpnames = useCallback(async () => {
    setLoading(true);

    try {
      const params = new URLSearchParams({
        page: String(page),
        limit: "10",
      });

      if (search.trim()) {
        params.set("search", search.trim());
      }

      if (startDate) {
        params.set("start_date", startDate);
      }

      if (endDate) {
        params.set("end_date", endDate);
      }

      const response = await fetch(`${API_URL}?${params.toString()}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data stock opname."
        );
      }

      setOpnames(result.data || []);

      setPagination(
        result.pagination || {
          page,
          limit: 10,
          total: (result.data || []).length,
          totalPages: 1,
        }
      );
    } catch (error) {
      console.error("Fetch stock opnames error:", error);

      setOpnames([]);
      setPagination({
        page: 1,
        limit: 10,
        total: 0,
        totalPages: 1,
      });
    } finally {
      setLoading(false);
    }
  }, [page, search, startDate, endDate]);

  // Mengambil daftar produk untuk form stock opname.
  const fetchProducts = useCallback(async () => {
    setLoadingProducts(true);

    try {
      const response = await fetch(`${PRODUCT_API_URL}?limit=100`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal mengambil daftar produk.");
      }

      setProducts(result.data || []);
    } catch (error) {
      console.error("Fetch products error:", error);
      setProducts([]);
    } finally {
      setLoadingProducts(false);
    }
  }, []);

  useEffect(() => {
    fetchOpnames();
  }, [fetchOpnames]);

  useEffect(() => {
    fetchProducts();
  }, [fetchProducts]);

  // Menghitung statistik berdasarkan data yang sedang ditampilkan.
  const statistics = useMemo(() => {
    const totalProducts = opnames.reduce(
      (total, item) => total + Number(item.total_products || 0),
      0
    );

    const totalDifference = opnames.reduce(
      (total, item) => total + Number(item.total_difference || 0),
      0
    );

    return {
      total: pagination.total || 0,
      products: totalProducts,
      difference: totalDifference,
    };
  }, [opnames, pagination.total]);

  // Menyaring produk berdasarkan nama dan SKU.
  const filteredProducts = useMemo(() => {
    const keyword = productSearch.toLowerCase().trim();

    return products.filter((product) => {
      const matchesSearch =
        !keyword ||
        product.name?.toLowerCase().includes(keyword) ||
        product.sku?.toLowerCase().includes(keyword);

      return product.is_active !== false && matchesSearch;
    });
  }, [products, productSearch]);

  // Membuka form stock opname baru.
  function openCreateForm() {
    setForm({
      ...initialForm,
      opname_date: new Date().toISOString().slice(0, 10),
    });

    setSelectedProduct("");
    setProductSearch("");
    setFormError("");
    setShowForm(true);
  }

  // Menutup form dan mengembalikan data ke kondisi awal.
  function closeForm() {
    setShowForm(false);
    setForm(initialForm);
    setSelectedProduct("");
    setProductSearch("");
    setFormError("");
  }

  // Menambahkan produk ke daftar stock opname.
  function addProduct() {
    if (!selectedProduct) {
      setFormError("Pilih produk terlebih dahulu.");
      return;
    }

    const product = products.find(
      (item) => String(item.id) === String(selectedProduct)
    );

    if (!product) {
      setFormError("Produk tidak ditemukan.");
      return;
    }

    const alreadyAdded = form.items.some(
      (item) => String(item.product_id) === String(product.id)
    );

    if (alreadyAdded) {
      setFormError("Produk tersebut sudah ditambahkan.");
      return;
    }

    setFormError("");

    setForm((previous) => ({
      ...previous,
      items: [
        ...previous.items,
        {
          product_id: product.id,
          sku: product.sku,
          name: product.name,
          unit: product.unit,
          system_stock: Number(product.stock_quantity),
          physical_stock: String(product.stock_quantity),
        },
      ],
    }));

    setSelectedProduct("");
    setProductSearch("");
  }

  // Mengubah jumlah stok fisik produk.
  function updatePhysicalStock(productId, value) {
    if (value !== "" && !/^\d+$/.test(value)) {
      setFormError(
        "Stok fisik harus berupa bilangan bulat dan tidak boleh negatif."
      );
      return;
    }

    setFormError("");

    setForm((previous) => ({
      ...previous,
      items: previous.items.map((item) =>
        String(item.product_id) === String(productId)
          ? { ...item, physical_stock: value }
          : item
      ),
    }));
  }

  // Menghapus produk dari daftar stock opname.
  function removeProduct(productId) {
    setFormError("");

    setForm((previous) => ({
      ...previous,
      items: previous.items.filter(
        (item) => String(item.product_id) !== String(productId)
      ),
    }));
  }

  // Memeriksa kelengkapan data sebelum disimpan.
  function validateForm() {
    if (!form.opname_date) {
      setFormError("Tanggal stock opname wajib diisi.");
      return false;
    }

    if (form.items.length === 0) {
      setFormError("Tambahkan minimal satu produk.");
      return false;
    }

    for (const item of form.items) {
      const physicalStock = Number(item.physical_stock);

      if (
        item.physical_stock === "" ||
        !Number.isSafeInteger(physicalStock) ||
        physicalStock < 0
      ) {
        setFormError(
          `Stok fisik ${item.name} harus berupa bilangan bulat minimal 0.`
        );
        return false;
      }
    }

    setFormError("");
    return true;
  }

  // Membuka modal konfirmasi penyimpanan stock opname.
  function requestCreateOpname() {
    if (!validateForm()) return;

    setActionError("");
    setShowConfirm(true);
  }

  // Menyimpan stock opname langsung dengan status COMPLETED.
  async function createOpname() {
    if (!validateForm()) {
      setShowConfirm(false);
      return;
    }

    setSubmitting(true);
    setActionError("");

    try {
      const response = await fetch(API_URL, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          opname_date: form.opname_date,
          notes: form.notes,
          status: "COMPLETED",
          items: form.items.map((item) => ({
            product_id: item.product_id,
            physical_stock: Number(item.physical_stock),
          })),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.message || "Gagal menyimpan stock opname.");
      }

      setShowConfirm(false);
      closeForm();

      setSuccess(
        "Stock opname berhasil disimpan dan stok produk telah disesuaikan."
      );

      await fetchOpnames();
      await fetchProducts();
    } catch (error) {
      setFormError(
        error.message || "Terjadi kesalahan saat menyimpan stock opname."
      );

      setShowConfirm(false);
    } finally {
      setSubmitting(false);
    }
  }

  // Mengambil detail stock opname berdasarkan ID.
  async function openDetail(opnameId) {
    setLoadingDetail(true);
    setDetail(null);
    setDetailError("");
    setSelectedOpname(opnameId);
    setShowDetail(true);

    try {
      const response = await fetch(`${API_URL}/${opnameId}`);
      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil detail stock opname."
        );
      }

      setDetail(result.data);
    } catch (error) {
      setDetailError(
        error.message || "Gagal mengambil detail stock opname."
      );
    } finally {
      setLoadingDetail(false);
    }
  }

  // Menutup modal detail stock opname.
  function closeDetail() {
    setShowDetail(false);
    setDetail(null);
    setDetailError("");
    setSelectedOpname(null);
  }

  // Menyimpan setelah pengguna menyetujui konfirmasi.
  async function handleConfirmAction() {
    setActionError("");
    await createOpname();
  }

  // Mengubah halaman ketika filter berubah.
  function handleFilterChange(callback) {
    callback();
    setPage(1);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Stock Opname
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Catat dan sesuaikan stok sistem dengan stok fisik.
          </p>
        </div>

        <button
          onClick={openCreateForm}
          className="rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-blue-700"
        >
          + Buat Stock Opname
        </button>
      </div>

      {success && (
        <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3">
          <p className="text-sm font-medium text-green-700">
            {success}
          </p>

          <button
            onClick={() => setSuccess("")}
            className="text-green-700 hover:text-green-900"
          >
            ✕
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <StatCard
          title="Total Stock Opname"
          value={formatNumber(statistics.total)}
          description="Seluruh data stock opname"
          color="blue"
        />

        <StatCard
          title="Total Produk Diperiksa"
          value={formatNumber(statistics.products)}
          description="Produk pada halaman ini"
          color="green"
        />

        <StatCard
          title="Total Selisih"
          value={formatNumber(statistics.difference)}
          description="Akumulasi selisih pada halaman ini"
          color="orange"
        />
      </div>

      <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
        <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Cari Stock Opname
            </label>

            <input
              type="text"
              value={search}
              onChange={(event) =>
                handleFilterChange(() => setSearch(event.target.value))
              }
              placeholder="Nomor opname..."
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            />
          </div>

          <div>
            <label className="mb-2 block text-sm font-medium text-gray-700">
              Dari Tanggal
            </label>

            <input
              type="date"
              value={startDate}
              onChange={(event) =>
                handleFilterChange(() => setStartDate(event.target.value))
              }
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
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
              onChange={(event) =>
                handleFilterChange(() => setEndDate(event.target.value))
              }
              className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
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
            className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 transition hover:bg-gray-50"
          >
            Reset Filter
          </button>
        </div>
      </div>

      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        <div className="border-b border-gray-200 px-5 py-4">
          <h2 className="font-semibold text-gray-900">
            Riwayat Stock Opname
          </h2>

          <p className="mt-1 text-xs text-gray-500">
            Daftar seluruh aktivitas pemeriksaan stok.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[850px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-3">Nomor Opname</th>
                <th className="px-5 py-3">Tanggal</th>
                <th className="px-5 py-3">Total Produk</th>
                <th className="px-5 py-3">Selisih</th>
                <th className="px-5 py-3">Dibuat Oleh</th>
                <th className="px-5 py-3">Status</th>
                <th className="px-5 py-3 text-right">Aksi</th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Memuat data stock opname...
                  </td>
                </tr>
              ) : opnames.length === 0 ? (
                <tr>
                  <td
                    colSpan="7"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Belum ada data stock opname.
                  </td>
                </tr>
              ) : (
                opnames.map((opname) => (
                  <tr key={opname.id} className="hover:bg-gray-50">
                    <td className="px-5 py-4 font-semibold text-gray-900">
                      {opname.opname_number}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatDate(opname.opname_date)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {formatNumber(opname.total_products)}
                    </td>

                    <td
                      className={`px-5 py-4 font-semibold ${getDifferenceColor(
                        Number(opname.total_difference)
                      )}`}
                    >
                      {Number(opname.total_difference) > 0 ? "+" : ""}
                      {formatNumber(opname.total_difference)}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {opname.created_by_name || "-"}
                    </td>

                    <td className="px-5 py-4">
                      <span className="rounded-full bg-green-100 px-3 py-1 text-xs font-semibold text-green-700">
                        Selesai
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end">
                        <button
                          onClick={() => openDetail(opname.id)}
                          className="rounded-lg border border-blue-200 px-3 py-1.5 text-xs font-medium text-blue-600 hover:bg-blue-50"
                        >
                          Detail
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        <div className="flex flex-col justify-between gap-3 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center">
          <p className="text-sm text-gray-500">
            Total {formatNumber(pagination.total)} data
          </p>

          <div className="flex items-center gap-2">
            <button
              disabled={page <= 1 || loading}
              onClick={() => setPage((previous) => previous - 1)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <span className="text-sm text-gray-600">
              {page} / {pagination.totalPages || 1}
            </span>

            <button
              disabled={page >= (pagination.totalPages || 1) || loading}
              onClick={() => setPage((previous) => previous + 1)}
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Selanjutnya
            </button>
          </div>
        </div>
      </div>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Buat Stock Opname
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  Masukkan jumlah stok fisik hasil pemeriksaan.
                </p>
              </div>

              <button
                onClick={closeForm}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                ✕
              </button>
            </div>

            <div className="space-y-5 p-6">
              <AlertBox message={formError} />

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Tanggal Stock Opname
                </label>

                <input
                  type="date"
                  value={form.opname_date}
                  onChange={(event) => {
                    setForm((previous) => ({
                      ...previous,
                      opname_date: event.target.value,
                    }));

                    setFormError("");
                  }}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Tambahkan Produk
                </label>

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_auto]">
                  <div className="space-y-2">
                    <input
                      type="text"
                      value={productSearch}
                      onChange={(event) =>
                        setProductSearch(event.target.value)
                      }
                      placeholder="Cari nama produk atau SKU..."
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    />

                    <select
                      value={selectedProduct}
                      onChange={(event) => {
                        setSelectedProduct(event.target.value);
                        setFormError("");
                      }}
                      disabled={loadingProducts}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                    >
                      <option value="">
                        {loadingProducts ? "Memuat produk..." : "Pilih Produk"}
                      </option>

                      {filteredProducts.map((product) => (
                        <option key={product.id} value={product.id}>
                          {product.sku} - {product.name} (Stok:{" "}
                          {formatNumber(product.stock_quantity)} {product.unit})
                        </option>
                      ))}
                    </select>
                  </div>

                  <button
                    onClick={addProduct}
                    disabled={loadingProducts}
                    className="self-end rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 disabled:opacity-50"
                  >
                    Tambah
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-3 flex items-center justify-between">
                  <h3 className="text-sm font-semibold text-gray-800">
                    Daftar Produk
                  </h3>

                  <span className="text-xs text-gray-500">
                    {form.items.length} produk
                  </span>
                </div>

                {form.items.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-gray-300 px-4 py-10 text-center">
                    <p className="text-sm text-gray-500">
                      Belum ada produk yang ditambahkan.
                    </p>
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-lg border border-gray-200">
                    <table className="w-full min-w-[600px] text-left text-sm">
                      <thead className="bg-gray-50 text-xs text-gray-500">
                        <tr>
                          <th className="px-4 py-3">Produk</th>
                          <th className="px-4 py-3">Stok Sistem</th>
                          <th className="px-4 py-3">Stok Fisik</th>
                          <th className="px-4 py-3">Selisih</th>
                          <th className="px-4 py-3">Aksi</th>
                        </tr>
                      </thead>

                      <tbody className="divide-y divide-gray-100">
                        {form.items.map((item) => {
                          const difference =
                            item.physical_stock === ""
                              ? 0
                              : Number(item.physical_stock) -
                                Number(item.system_stock);

                          return (
                            <tr key={item.product_id}>
                              <td className="px-4 py-3">
                                <p className="font-medium text-gray-900">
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
                                  onChange={(event) =>
                                    updatePhysicalStock(
                                      item.product_id,
                                      event.target.value
                                    )
                                  }
                                  className="w-24 rounded-lg border border-gray-300 px-2 py-1.5 outline-none focus:border-blue-500"
                                />
                              </td>

                              <td
                                className={`px-4 py-3 font-semibold ${getDifferenceColor(
                                  difference
                                )}`}
                              >
                                {difference > 0 ? "+" : ""}
                                {formatNumber(difference)}
                              </td>

                              <td className="px-4 py-3">
                                <button
                                  onClick={() =>
                                    removeProduct(item.product_id)
                                  }
                                  className="text-xs font-medium text-red-600 hover:text-red-800"
                                >
                                  Hapus
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>

              <div>
                <label className="mb-2 block text-sm font-medium text-gray-700">
                  Catatan
                </label>

                <textarea
                  rows={3}
                  value={form.notes}
                  onChange={(event) =>
                    setForm((previous) => ({
                      ...previous,
                      notes: event.target.value,
                    }))
                  }
                  placeholder="Tambahkan catatan jika diperlukan..."
                  className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
                />
              </div>
            </div>

            <div className="flex justify-end gap-3 border-t border-gray-200 px-6 py-4">
              <button
                onClick={closeForm}
                className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Batal
              </button>

              <button
                onClick={requestCreateOpname}
                className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-semibold text-white hover:bg-blue-700"
              >
                Simpan Stock Opname
              </button>
            </div>
          </div>
        </div>
      )}

      {showDetail && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="my-8 w-full max-w-3xl rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  Detail Stock Opname
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  Informasi dan hasil pemeriksaan stok.
                </p>
              </div>

              <button
                onClick={closeDetail}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                ✕
              </button>
            </div>

            <div className="space-y-5 p-6">
              <AlertBox message={detailError} />

              {loadingDetail ? (
                <p className="py-10 text-center text-sm text-gray-500">
                  Memuat detail stock opname...
                </p>
              ) : detail ? (
                <>
                  <div className="grid grid-cols-2 gap-5 rounded-lg bg-gray-50 p-4 md:grid-cols-3">
                    <DetailField
                      label="Nomor Opname"
                      value={detail.opname_number}
                    />

                    <DetailField
                      label="Tanggal"
                      value={formatDate(detail.opname_date)}
                    />

                    <DetailField
                      label="Status"
                      value="Selesai"
                    />

                    <DetailField
                      label="Dibuat Oleh"
                      value={detail.created_by_name}
                    />

                    <DetailField
                      label="Diselesaikan Oleh"
                      value={detail.completed_by_name}
                    />

                    <DetailField
                      label="Waktu Penyelesaian"
                      value={
                        detail.completed_at
                          ? new Date(detail.completed_at).toLocaleString(
                              "id-ID"
                            )
                          : "-"
                      }
                    />
                  </div>

                  <div>
                    <h3 className="mb-3 text-sm font-semibold text-gray-800">
                      Rincian Produk
                    </h3>

                    <div className="overflow-x-auto rounded-lg border border-gray-200">
                      <table className="w-full min-w-[600px] text-left text-sm">
                        <thead className="bg-gray-50 text-xs text-gray-500">
                          <tr>
                            <th className="px-4 py-3">Produk</th>
                            <th className="px-4 py-3">Stok Sistem</th>
                            <th className="px-4 py-3">Stok Fisik</th>
                            <th className="px-4 py-3">Selisih</th>
                          </tr>
                        </thead>

                        <tbody className="divide-y divide-gray-100">
                          {(detail.items || []).map((item) => (
                            <tr key={item.id}>
                              <td className="px-4 py-3">
                                <p className="font-medium text-gray-900">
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

                              <td
                                className={`px-4 py-3 font-semibold ${getDifferenceColor(
                                  Number(item.difference)
                                )}`}
                              >
                                {Number(item.difference) > 0 ? "+" : ""}
                                {formatNumber(item.difference)}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>

                  <div>
                    <p className="text-xs font-medium text-gray-500">
                      Catatan
                    </p>

                    <p className="mt-1 text-sm text-gray-700">
                      {detail.notes || "Tidak ada catatan."}
                    </p>
                  </div>
                </>
              ) : null}
            </div>

            <div className="flex justify-end border-t border-gray-200 px-6 py-4">
              <button
                onClick={closeDetail}
                className="rounded-lg border border-gray-300 px-5 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {showConfirm && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-blue-100 text-xl font-bold text-blue-700">
              !
            </div>

            <h2 className="text-lg font-bold text-gray-900">
              Konfirmasi Stock Opname
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-600">
              Apakah Anda yakin ingin menyimpan hasil stock opname ini?
              Setelah disimpan, stok produk akan langsung disesuaikan dengan
              jumlah stok fisik. Tindakan ini tidak dapat dibatalkan.
            </p>

            <div className="mt-4">
              <AlertBox message={actionError} />
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => {
                  setShowConfirm(false);
                  setActionError("");
                }}
                disabled={submitting}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                onClick={handleConfirmAction}
                disabled={submitting}
                className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {submitting ? "Menyimpan..." : "Ya, Simpan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
