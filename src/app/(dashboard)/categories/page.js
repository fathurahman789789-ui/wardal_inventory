"use client";

import { useCallback, useEffect, useState } from "react";

const initialForm = {
  name: "",
  description: "",
};

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [processing, setProcessing] = useState(false);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("active");

  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({
    page: 1,
    limit: 10,
    total: 0,
    totalPages: 1,
  });

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [confirmCategory, setConfirmCategory] = useState(null);

  const [notification, setNotification] = useState({
    type: "",
    message: "",
  });

  const [formAlert, setFormAlert] = useState({
    open: false,
    title: "Periksa Kembali",
    message: "",
  });

  // Menampilkan alert modal.
  const showFormAlert = (
    message,
    title = "Periksa Kembali"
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
      title: "Periksa Kembali",
      message: "",
    });
  };

  // Notifikasi berhasil.
  const showNotification = (type, message) => {
    setNotification({
      type,
      message,
    });

    setTimeout(() => {
      setNotification({
        type: "",
        message: "",
      });
    }, 3000);
  };

  // Mengambil data kategori.
  const fetchCategories = useCallback(async () => {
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

      const response = await fetch(
        `/api/categories?${params.toString()}`,
        {
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.message || "Gagal mengambil data kategori."
        );
      }

      setCategories(result.data || []);

      setPagination(
        result.pagination || {
          page: 1,
          limit: 10,
          total: result.data?.length || 0,
          totalPages: 1,
        }
      );
    } catch (error) {
      showNotification(
        "error",
        error.message || "Gagal mengambil data kategori."
      );
    } finally {
      setLoading(false);
    }
  }, [page, search, statusFilter]);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Statistik kategori.
  const statistics = {
    total: pagination.total,
    active: categories.filter(
      (category) => category.is_active
    ).length,
    inactive: categories.filter(
      (category) => !category.is_active
    ).length,
  };

  // Membuka form tambah.
  const openAddModal = () => {
    closeFormAlert();

    setEditingCategory(null);
    setForm(initialForm);
    setModalOpen(true);
  };

  // Membuka form edit.
  const openEditModal = (category) => {
    if (!category.is_active) {
      showFormAlert(
        "Kategori nonaktif tidak dapat diedit. Aktifkan kategori terlebih dahulu.",
        "Kategori Tidak Aktif"
      );
      return;
    }

    closeFormAlert();

    setEditingCategory(category);

    setForm({
      name: category.name || "",
      description: category.description || "",
    });

    setModalOpen(true);
  };

  // Menutup form.
  const closeModal = () => {
    if (saving) return;

    closeFormAlert();

    setModalOpen(false);
    setEditingCategory(null);
    setForm(initialForm);
  };

  // Mengubah input.
  const handleChange = (event) => {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  };

  // Validasi form.
  const validateForm = () => {
    const name = form.name.trim();
    const description = form.description.trim();

    if (!name) {
      showFormAlert("Nama kategori wajib diisi.");
      return false;
    }

    if (name.length < 2) {
      showFormAlert(
        "Nama kategori minimal terdiri dari 2 karakter."
      );
      return false;
    }

    if (name.length > 100) {
      showFormAlert(
        "Nama kategori tidak boleh lebih dari 100 karakter."
      );
      return false;
    }

    if (description.length > 1000) {
      showFormAlert(
        "Deskripsi kategori tidak boleh lebih dari 1000 karakter."
      );
      return false;
    }

    return true;
  };

  // Tambah dan edit kategori.
  const handleSubmit = async (event) => {
    event.preventDefault();

    closeFormAlert();

    if (!validateForm()) return;

    const payload = {
      name: form.name.trim(),
      description: form.description.trim() || null,
    };

    try {
      setSaving(true);

      const wasEditing = Boolean(editingCategory);

      const url = wasEditing
        ? `/api/categories/${editingCategory.id}`
        : "/api/categories";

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
          result.message || "Gagal menyimpan kategori.",
          "Kategori Gagal Disimpan"
        );
        return;
      }

      setModalOpen(false);
      setEditingCategory(null);
      setForm(initialForm);

      showNotification(
        "success",
        wasEditing
          ? "Kategori berhasil diperbarui."
          : "Kategori berhasil ditambahkan."
      );

      if (!wasEditing && page !== 1) {
        setPage(1);
      } else {
        await fetchCategories();
      }
    } catch (error) {
      showFormAlert(
        error.message || "Terjadi kesalahan saat menyimpan kategori.",
        "Terjadi Kesalahan"
      );
    } finally {
      setSaving(false);
    }
  };

  // Menonaktifkan atau mengaktifkan kategori.
  const handleStatusChange = async () => {
    if (!confirmCategory || processing) return;

    const category = confirmCategory;
    const activate = !category.is_active;

    try {
      setProcessing(true);

      const response = await fetch(
        `/api/categories/${category.id}`,
        {
          method: activate ? "PATCH" : "DELETE",
          headers: activate
            ? {
                "Content-Type": "application/json",
              }
            : undefined,
          body: activate
            ? JSON.stringify({
                is_active: true,
              })
            : undefined,
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        setConfirmCategory(null);

        showFormAlert(
          result.message ||
            `Gagal ${activate ? "mengaktifkan" : "menonaktifkan"} kategori.`,
          "Status Kategori Gagal Diubah"
        );

        return;
      }

      setConfirmCategory(null);

      showNotification(
        "success",
        activate
          ? "Kategori berhasil diaktifkan."
          : "Kategori berhasil dinonaktifkan."
      );

      // Jika kategori terakhir di halaman dinonaktifkan,
      // kembali ke halaman sebelumnya bila diperlukan.
      if (
        !activate &&
        categories.length === 1 &&
        page > 1
      ) {
        setPage((current) => current - 1);
      } else {
        await fetchCategories();
      }
    } catch (error) {
      setConfirmCategory(null);

      showFormAlert(
        error.message || "Terjadi kesalahan saat mengubah status kategori.",
        "Terjadi Kesalahan"
      );
    } finally {
      setProcessing(false);
    }
  };

  const handleSearchChange = (value) => {
    setSearch(value);
    setPage(1);
  };

  const handleFilterChange = (value) => {
    setStatusFilter(value);
    setPage(1);
  };

  const isLastPage =
    page >= (pagination.totalPages || 1);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Categories
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Kelola kategori untuk mengelompokkan produk.
          </p>
        </div>

        <button
          onClick={openAddModal}
          className="rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 cursor-pointer"
        >
          + Tambah Kategori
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
          title="Total Kategori"
          value={statistics.total}
          description="Jumlah seluruh kategori sesuai filter"
          color="blue"
        />

        <StatCard
          title="Kategori Aktif"
          value={statistics.active}
          description="Kategori aktif pada halaman ini"
          color="green"
        />

        <StatCard
          title="Kategori Nonaktif"
          value={statistics.inactive}
          description="Kategori nonaktif pada halaman ini"
          color="red"
        />
      </div>

      {/* Category Table */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white">
        {/* Search and Filter */}
        <div className="flex flex-col gap-4 border-b border-gray-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Kategori
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Menampilkan {categories.length} dari{" "}
              {pagination.total} kategori
            </p>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <input
              type="text"
              value={search}
              onChange={(event) =>
                handleSearchChange(event.target.value)
              }
              placeholder="Cari nama kategori..."
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />

            <select
              value={statusFilter}
              onChange={(event) =>
                handleFilterChange(event.target.value)
              }
              className="rounded-lg border border-gray-300 px-3 py-2 text-sm outline-none focus:border-blue-500 cursor-pointer"
            >
              <option value="active">Aktif</option>
              <option value="inactive">Nonaktif</option>
              <option value="all">Semua Status</option>
            </select>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[800px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-5 py-4 font-semibold">
                  Nama Kategori
                </th>

                <th className="px-5 py-4 font-semibold">
                  Deskripsi
                </th>

                <th className="px-5 py-4 font-semibold">
                  Tanggal Dibuat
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
                    colSpan="5"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Memuat data kategori...
                  </td>
                </tr>
              ) : categories.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    className="px-5 py-12 text-center text-gray-500"
                  >
                    Tidak ada kategori ditemukan.
                  </td>
                </tr>
              ) : (
                categories.map((category) => (
                  <tr
                    key={category.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="px-5 py-4">
                      <p className="font-medium text-gray-900">
                        {category.name}
                      </p>
                    </td>

                    <td className="max-w-sm px-5 py-4 text-gray-600">
                      <p className="line-clamp-2">
                        {category.description || "-"}
                      </p>
                    </td>

                    <td className="px-5 py-4 text-gray-600">
                      {category.created_at
                        ? new Date(
                            category.created_at
                          ).toLocaleDateString("id-ID", {
                            day: "2-digit",
                            month: "short",
                            year: "numeric",
                          })
                        : "-"}
                    </td>

                    <td className="px-5 py-4">
                      <span
                        className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                          category.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-gray-100 text-gray-600"
                        }`}
                      >
                        {category.is_active
                          ? "Aktif"
                          : "Nonaktif"}
                      </span>
                    </td>

                    <td className="px-5 py-4">
                      <div className="flex justify-end gap-2">
                        {category.is_active ? (
                          <>
                            <button
                              onClick={() =>
                                openEditModal(category)
                              }
                              className="rounded-lg border border-gray-300 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-100 cursor-pointer"
                            >
                              Edit
                            </button>

                            <button
                              onClick={() =>
                                setConfirmCategory(category)
                              }
                              className="rounded-lg bg-red-50 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-100 cursor-pointer"
                            >
                              Nonaktifkan
                            </button>
                          </>
                        ) : (
                          <button
                            onClick={() =>
                              setConfirmCategory(category)
                            }
                            className="rounded-lg bg-green-50 px-3 py-1.5 text-xs font-medium text-green-700 transition hover:bg-green-100"
                          >
                            Aktifkan
                          </button>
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
            Halaman {pagination.page || page} dari{" "}
            {pagination.totalPages || 1}
          </p>

          <div className="flex gap-2">
            <button
              onClick={() =>
                setPage((current) =>
                  Math.max(1, current - 1)
                )
              }
              disabled={page <= 1 || loading}
              className="rounded-lg border border-gray-300 px-3 py-2 text-xs font-medium text-gray-700 hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Sebelumnya
            </button>

            <button
              onClick={() =>
                setPage((current) =>
                  Math.min(
                    pagination.totalPages || 1,
                    current + 1
                  )
                )
              }
              disabled={isLastPage || loading}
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
          <div className="my-8 w-full max-w-lg rounded-xl bg-white shadow-xl">
            <div className="flex items-center justify-between border-b border-gray-200 px-6 py-4">
              <div>
                <h2 className="text-lg font-semibold text-gray-900">
                  {editingCategory
                    ? "Edit Kategori"
                    : "Tambah Kategori"}
                </h2>

                <p className="mt-1 text-xs text-gray-500">
                  Lengkapi informasi kategori.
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

            <form
              onSubmit={handleSubmit}
              className="space-y-5 p-6"
            >
              <FormField label="Nama Kategori" required>
                <input
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleChange}
                  maxLength={100}
                  placeholder="Contoh: Elektronik"
                  className="form-input"
                />
              </FormField>

              <FormField label="Deskripsi">
                <textarea
                  name="description"
                  value={form.description}
                  onChange={handleChange}
                  maxLength={1000}
                  rows={4}
                  placeholder="Masukkan deskripsi kategori (opsional)"
                  className="form-input resize-none"
                />

                <p className="mt-1 text-right text-xs text-gray-400">
                  {form.description.length}/1000 karakter
                </p>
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
                  className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {saving
                    ? "Menyimpan..."
                    : "Simpan Kategori"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Activation / Deactivation Confirmation */}
      {confirmCategory && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div
              className={`mb-4 flex h-12 w-12 items-center justify-center rounded-full ${
                confirmCategory.is_active
                  ? "bg-red-100 text-red-600"
                  : "bg-green-100 text-green-600"
              }`}
            >
              <span className="text-xl font-bold">!</span>
            </div>

            <h2 className="text-lg font-semibold text-gray-900">
              {confirmCategory.is_active
                ? "Nonaktifkan Kategori?"
                : "Aktifkan Kategori?"}
            </h2>

            <p className="mt-2 text-sm leading-6 text-gray-500">
              {confirmCategory.is_active
                ? "Apakah Anda yakin ingin menonaktifkan kategori"
                : "Apakah Anda yakin ingin mengaktifkan kembali kategori"}{" "}
              <strong className="text-gray-800">
                {confirmCategory.name}
              </strong>
              ?
            </p>

            {confirmCategory.is_active && (
              <p className="mt-2 text-xs leading-5 text-gray-500">
                Kategori yang dinonaktifkan tidak dapat digunakan
                untuk membuat produk baru sampai diaktifkan kembali.
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                onClick={() => setConfirmCategory(null)}
                disabled={processing}
                className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-medium text-gray-700 hover:bg-gray-50 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                onClick={handleStatusChange}
                disabled={processing}
                className={`rounded-lg px-4 py-2 text-sm font-medium text-white disabled:opacity-60 ${
                  confirmCategory.is_active
                    ? "bg-red-600 hover:bg-red-700"
                    : "bg-green-600 hover:bg-green-700"
                }`}
              >
                {processing
                  ? "Memproses..."
                  : confirmCategory.is_active
                    ? "Ya, Nonaktifkan"
                    : "Ya, Aktifkan"}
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

        <span
          className={`rounded-lg px-2.5 py-1 text-xs font-semibold ${colors[color]}`}
        >
          {title === "Total Kategori"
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
