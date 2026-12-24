"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useState,
} from "react";

const initialForm = {
  name: "",
  phone: "",
  email: "",
  address: "",
};

const ITEMS_PER_PAGE = 10;

export default function SuppliersPage() {
  const [suppliers, setSuppliers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [changingStatus, setChangingStatus] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("ALL");
  const [currentPage, setCurrentPage] = useState(1);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingSupplier, setEditingSupplier] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [confirmModal, setConfirmModal] = useState({
    open: false,
    supplier: null,
    action: null,
  });

  const [notification, setNotification] = useState({
    type: "",
    message: "",
  });

  const [formAlert, setFormAlert] = useState({
    open: false,
    title: "Periksa Kembali Data",
    message: "",
  });

  // Menampilkan notifikasi setelah proses berhasil atau gagal
  const showNotification = (type, message) => {
    setNotification({ type, message });

    setTimeout(() => {
      setNotification({ type: "", message: "" });
    }, 3000);
  };

  // Menampilkan modal peringatan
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

  // Menutup modal peringatan
  const closeFormAlert = () => {
    setFormAlert({
      open: false,
      title: "Periksa Kembali Data",
      message: "",
    });
  };

  // Mengambil seluruh data pemasok dari API
  const fetchSuppliers = useCallback(async () => {
    try {
      setLoading(true);

      const response = await fetch("/api/suppliers", {
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data pemasok."
        );
      }

      setSuppliers(result.data || []);
    } catch (error) {
      showNotification("error", error.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchSuppliers();
  }, [fetchSuppliers]);

  // Memfilter pemasok berdasarkan pencarian dan status
  const filteredSuppliers = useMemo(() => {
    return suppliers.filter((supplier) => {
      const keyword = search.trim().toLowerCase();

      const matchesSearch =
        supplier.name?.toLowerCase().includes(keyword) ||
        supplier.email?.toLowerCase().includes(keyword) ||
        supplier.phone?.toLowerCase().includes(keyword);

      const matchesStatus =
        statusFilter === "ALL" ||
        (statusFilter === "ACTIVE" && supplier.is_active) ||
        (statusFilter === "INACTIVE" && !supplier.is_active);

      return matchesSearch && matchesStatus;
    });
  }, [suppliers, search, statusFilter]);

  // Menghitung statistik pemasok
  const statistics = useMemo(
    () => ({
      total: suppliers.length,
      active: suppliers.filter((item) => item.is_active).length,
      inactive: suppliers.filter((item) => !item.is_active).length,
    }),
    [suppliers]
  );

  // Menghitung jumlah halaman berdasarkan hasil filter
  const totalPages = Math.ceil(
    filteredSuppliers.length / ITEMS_PER_PAGE
  );

  // Memastikan halaman aktif tidak melebihi jumlah halaman tersedia
  const safeCurrentPage = Math.min(
    currentPage,
    Math.max(totalPages, 1)
  );

  // Mengambil data sesuai halaman yang sedang ditampilkan
  const paginatedSuppliers = useMemo(() => {
    const startIndex =
      (safeCurrentPage - 1) * ITEMS_PER_PAGE;

    return filteredSuppliers.slice(
      startIndex,
      startIndex + ITEMS_PER_PAGE
    );
  }, [filteredSuppliers, safeCurrentPage]);

  // Menghitung nomor data pertama dan terakhir
  const startItem =
    filteredSuppliers.length === 0
      ? 0
      : (safeCurrentPage - 1) * ITEMS_PER_PAGE + 1;

  const endItem = Math.min(
    safeCurrentPage * ITEMS_PER_PAGE,
    filteredSuppliers.length
  );

  // Mengembalikan halaman ke pertama ketika pencarian atau filter berubah
  useEffect(() => {
    setCurrentPage(1);
  }, [search, statusFilter]);

  // Menyesuaikan halaman jika jumlah data berkurang
  useEffect(() => {
    if (currentPage !== safeCurrentPage) {
      setCurrentPage(safeCurrentPage);
    }
  }, [currentPage, safeCurrentPage]);

  // Menentukan nomor halaman yang ditampilkan
  const getPaginationPages = () => {
    const pages = [];

    for (let i = 1; i <= totalPages; i++) {
      if (
        i === 1 ||
        i === totalPages ||
        Math.abs(i - safeCurrentPage) <= 1
      ) {
        pages.push(i);
      }
    }

    return pages;
  };

  // Membuka modal untuk menambahkan pemasok
  const openAddModal = () => {
    setEditingSupplier(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  // Membuka modal untuk mengedit pemasok
  const openEditModal = (supplier) => {
    setEditingSupplier(supplier);

    setForm({
      name: supplier.name || "",
      phone: supplier.phone || "",
      email: supplier.email || "",
      address: supplier.address || "",
    });

    setModalOpen(true);
  };

  // Menutup modal pemasok
  const closeModal = () => {
    if (saving) return;

    setModalOpen(false);
    setEditingSupplier(null);
    setForm(initialForm);
  };

  // Memperbarui nilai input form
  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Memvalidasi data sebelum dikirim ke API
  const validateForm = () => {
    const name = form.name.trim();
    const email = form.email.trim();
    const phone = form.phone.trim();

    if (!name) {
      showFormAlert("Nama pemasok wajib diisi.");
      return false;
    }

    if (name.length < 2) {
      showFormAlert(
        "Nama pemasok minimal terdiri dari 2 karakter."
      );
      return false;
    }

    if (name.length > 100) {
      showFormAlert(
        "Nama pemasok maksimal 100 karakter."
      );
      return false;
    }

    if (
      email &&
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
    ) {
      showFormAlert(
        "Format email tidak valid. Periksa kembali email pemasok."
      );
      return false;
    }

    if (phone.length > 30) {
      showFormAlert(
        "Nomor telepon maksimal 30 karakter."
      );
      return false;
    }

    return true;
  };

  // Menyimpan pemasok baru atau memperbarui pemasok
  const handleSubmit = async (event) => {
    event.preventDefault();

    if (!validateForm()) return;

    try {
      setSaving(true);

      const isEditing = Boolean(editingSupplier);

      const url = isEditing
        ? `/api/suppliers/${editingSupplier.id}`
        : "/api/suppliers";

      const method = isEditing ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          name: form.name.trim(),
          phone: form.phone.trim(),
          email: form.email.trim(),
          address: form.address.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal menyimpan data pemasok."
        );
      }

      setModalOpen(false);
      setEditingSupplier(null);
      setForm(initialForm);
      setCurrentPage(1);

      showNotification(
        "success",
        isEditing
          ? "Data pemasok berhasil diperbarui."
          : "Pemasok berhasil ditambahkan."
      );

      await fetchSuppliers();
    } catch (error) {
      showFormAlert(
        error.message ||
          "Terjadi kesalahan saat menyimpan pemasok.",
        "Gagal Menyimpan Pemasok"
      );
    } finally {
      setSaving(false);
    }
  };

  // Membuka konfirmasi untuk mengubah status pemasok
  const openStatusConfirmation = (supplier) => {
    setConfirmModal({
      open: true,
      supplier,
      action: supplier.is_active ? "deactivate" : "activate",
    });
  };

  // Menutup modal konfirmasi perubahan status
  const closeStatusConfirmation = () => {
    if (changingStatus) return;

    setConfirmModal({
      open: false,
      supplier: null,
      action: null,
    });
  };

  // Mengaktifkan atau menonaktifkan pemasok
  const handleStatusChange = async () => {
    const { supplier, action } = confirmModal;

    if (!supplier || !action || changingStatus) return;

    try {
      setChangingStatus(true);

      const isActivating = action === "activate";

      const response = await fetch(
        `/api/suppliers/${supplier.id}`,
        isActivating
          ? {
              method: "PATCH",
              headers: {
                "Content-Type": "application/json",
              },
              body: JSON.stringify({ is_active: true }),
            }
          : {
              method: "DELETE",
            }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengubah status pemasok."
        );
      }

      setConfirmModal({
        open: false,
        supplier: null,
        action: null,
      });

      showNotification(
        "success",
        isActivating
          ? "Pemasok berhasil diaktifkan."
          : "Pemasok berhasil dinonaktifkan."
      );

      await fetchSuppliers();
    } catch (error) {
      showFormAlert(
        error.message ||
          "Terjadi kesalahan saat mengubah status pemasok.",
        "Gagal Mengubah Status"
      );
    } finally {
      setChangingStatus(false);
    }
  };

  return (
    <div className="space-y-6">

      {/* Header halaman */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Suppliers
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Kelola data pemasok barang untuk kebutuhan inventaris.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="cursor-pointer rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          + Tambah Pemasok
        </button>
      </div>

      {/* Notifikasi */}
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

      {/* Statistik pemasok */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Pemasok"
          value={statistics.total}
          description="Seluruh pemasok terdaftar"
        />

        <StatCard
          title="Pemasok Aktif"
          value={statistics.active}
          description="Dapat digunakan untuk transaksi"
          color="green"
        />

        <StatCard
          title="Pemasok Nonaktif"
          value={statistics.inactive}
          description="Tidak aktif digunakan"
          color="red"
        />
      </div>

      {/* Tabel daftar pemasok */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">

        {/* Pencarian dan filter */}
        <div className="flex flex-col gap-3 border-b border-gray-200 p-4 md:flex-row md:items-center md:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Pemasok
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              {filteredSuppliers.length} pemasok ditemukan
            </p>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari nama, email, telepon..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500"
            >
              <option value="ALL">Semua Status</option>
              <option value="ACTIVE">Aktif</option>
              <option value="INACTIVE">Nonaktif</option>
            </select>
          </div>
        </div>

        {/* Isi tabel pemasok */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">
                  Pemasok
                </th>
                <th className="px-5 py-4 font-semibold">
                  Telepon
                </th>
                <th className="px-5 py-4 font-semibold">
                  Email
                </th>
                <th className="px-5 py-4 font-semibold">
                  Alamat
                </th>
                <th className="px-5 py-4 font-semibold">
                  Status
                </th>
                <th className="px-5 py-4 text-right font-semibold">
                  Aksi
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Memuat data pemasok...
                  </td>
                </tr>
              ) : filteredSuppliers.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Tidak ada data pemasok ditemukan.
                  </td>
                </tr>
              ) : (
                paginatedSuppliers.map((supplier) => (
                  <tr
                    key={supplier.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">
                        {supplier.name}
                      </p>

                      <p className="mt-1 text-xs text-gray-400">
                        ID: {String(supplier.id).slice(0, 8)}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {supplier.phone || "-"}
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {supplier.email || "-"}
                    </td>

                    <td className="max-w-[200px] truncate px-5 py-4 text-gray-600">
                      {supplier.address || "-"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          supplier.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {supplier.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        <button
                          onClick={() => openEditModal(supplier)}
                          className="cursor-pointer rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100"
                        >
                          Edit
                        </button>

                        <button
                          onClick={() =>
                            openStatusConfirmation(supplier)
                          }
                          className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium ${
                            supplier.is_active
                              ? "bg-red-50 text-red-600 hover:bg-red-100"
                              : "bg-green-50 text-green-600 hover:bg-green-100"
                          }`}
                        >
                          {supplier.is_active
                            ? "Nonaktifkan"
                            : "Aktifkan"}
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Navigasi pagination */}
        {!loading && filteredSuppliers.length > 0 && (
          <div className="flex flex-col gap-4 border-t border-gray-200 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">

            <p className="text-sm text-gray-500">
              Menampilkan{" "}
              <span className="font-medium text-gray-900">
                {startItem}-{endItem}
              </span>{" "}
              dari{" "}
              <span className="font-medium text-gray-900">
                {filteredSuppliers.length}
              </span>{" "}
              pemasok
            </p>

            <div className="flex items-center justify-between gap-2 sm:justify-end">

              <button
                onClick={() =>
                  setCurrentPage((previous) =>
                    Math.max(previous - 1, 1)
                  )
                }
                disabled={safeCurrentPage === 1}
                className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Sebelumnya
              </button>

              <div className="flex items-center gap-1">
                {getPaginationPages().map(
                  (pageNumber, index, pages) => (
                    <React.Fragment key={pageNumber}>
                      {index > 0 &&
                        pages[index - 1] !== pageNumber - 1 && (
                          <span className="px-1 text-gray-400">
                            ...
                          </span>
                        )}

                      <button
                        onClick={() =>
                          setCurrentPage(pageNumber)
                        }
                        className={`h-9 min-w-9 cursor-pointer rounded-lg px-3 text-sm font-medium transition ${
                          safeCurrentPage === pageNumber
                            ? "bg-blue-600 text-white"
                            : "border border-gray-300 text-gray-700 hover:bg-gray-50"
                        }`}
                      >
                        {pageNumber}
                      </button>
                    </React.Fragment>
                  )
                )}
              </div>

              <button
                onClick={() =>
                  setCurrentPage((previous) =>
                    Math.min(previous + 1, totalPages)
                  )
                }
                disabled={safeCurrentPage === totalPages}
                className="cursor-pointer rounded-lg border border-gray-300 px-3 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
              >
                Selanjutnya
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Modal tambah dan edit pemasok */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">

            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {editingSupplier
                    ? "Edit Pemasok"
                    : "Tambah Pemasok"}
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  Lengkapi informasi pemasok di bawah ini.
                </p>
              </div>

              <button
                onClick={closeModal}
                disabled={saving}
                className="text-xl text-gray-400 hover:text-gray-700"
              >
                &times;
              </button>
            </div>

            <form
              onSubmit={handleSubmit}
              className="space-y-4 p-6"
            >
              <FormField label="Nama Pemasok" required>
                <input
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  required
                  maxLength={100}
                  placeholder="Contoh: PT Sumber Makmur"
                  className="form-input"
                />
              </FormField>

              <FormField label="Nomor Telepon">
                <input
                  type="text"
                  name="phone"
                  value={form.phone}
                  onChange={handleChange}
                  maxLength={30}
                  placeholder="Contoh: 081234567890"
                  className="form-input"
                />
              </FormField>

              <FormField label="Email">
                <input
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleChange}
                  placeholder="supplier@example.com"
                  className="form-input"
                />
              </FormField>

              <FormField label="Alamat">
                <textarea
                  name="address"
                  value={form.address}
                  onChange={handleChange}
                  rows="3"
                  placeholder="Masukkan alamat pemasok"
                  className="form-input resize-none"
                />
              </FormField>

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
                  {saving ? "Menyimpan..." : "Simpan"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal konfirmasi perubahan status */}
      {confirmModal.open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">

            <div
              className={`mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
                confirmModal.action === "activate"
                  ? "bg-green-100 text-green-600"
                  : "bg-red-100 text-red-600"
              }`}
            >
              <span className="text-xl">
                {confirmModal.action === "activate" ? "✓" : "!"}
              </span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              {confirmModal.action === "activate"
                ? "Aktifkan Pemasok?"
                : "Nonaktifkan Pemasok?"}
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              Apakah Anda yakin ingin{" "}
              {confirmModal.action === "activate"
                ? "mengaktifkan"
                : "menonaktifkan"}{" "}
              pemasok{" "}
              <strong className="text-gray-800">
                {confirmModal.supplier?.name}
              </strong>
              ?
            </p>

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={closeStatusConfirmation}
                disabled={changingStatus}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50"
              >
                Batal
              </button>

              <button
                onClick={handleStatusChange}
                disabled={changingStatus}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                  confirmModal.action === "activate"
                    ? "bg-green-600 hover:bg-green-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {changingStatus
                  ? "Memproses..."
                  : `Ya, ${
                      confirmModal.action === "activate"
                        ? "Aktifkan"
                        : "Nonaktifkan"
                    }`}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal peringatan form */}
      {formAlert.open && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-2xl">

            <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
              <span className="text-2xl font-bold">!</span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              {formAlert.title}
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-600">
              {formAlert.message}
            </p>

            <div className="mt-6 flex justify-end">
              <button
                onClick={closeFormAlert}
                className="rounded-lg bg-blue-600 px-5 py-2 text-sm font-medium text-white transition hover:bg-blue-700"
              >
                Mengerti
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Styling input form */}
      <style jsx>{`
        .form-input {
          width: 100%;
          border: 1px solid #d1d5db;
          border-radius: 0.5rem;
          padding: 0.625rem 0.75rem;
          font-size: 0.875rem;
          outline: none;
        }

        .form-input:focus {
          border-color: #3b82f6;
          box-shadow: 0 0 0 2px #dbeafe;
        }
      `}</style>
    </div>
  );
}

// Komponen kartu statistik pemasok
function StatCard({
  title,
  value,
  description,
  color = "blue",
}) {
  const colors = {
    blue: "bg-blue-50 text-blue-600",
    green: "bg-green-50 text-green-600",
    red: "bg-red-50 text-red-600",
  };

  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5">
      <div className="flex items-center justify-between">
        <p className="text-sm font-medium text-gray-500">
          {title}
        </p>

        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}
        >
          {title === "Total Pemasok"
            ? "TOTAL"
            : title.toUpperCase()}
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

// Komponen label dan input form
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
