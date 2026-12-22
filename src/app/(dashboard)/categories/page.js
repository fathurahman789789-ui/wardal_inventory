
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const initialForm = {
  name: "",
  description: "",
};

export default function CategoriesPage() {
  const [categories, setCategories] = useState([]);
  const [categoryStatus, setCategoryStatus] = useState("all");
  const [search, setSearch] = useState("");

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [statusModal, setStatusModal] = useState({
    open: false,
    category: null,
    action: null,
  });

  // Mengambil seluruh kategori
  const fetchCategories = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await fetch("/api/categories?status=all");
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Gagal mengambil data kategori."
        );
      }

      setCategories(Array.isArray(result.data) ? result.data : []);
    } catch (err) {
      setError(err.message || "Terjadi kesalahan saat mengambil kategori.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchCategories();
  }, [fetchCategories]);

  // Statistik
  const totalCategories = categories.length;

  const activeCategories = categories.filter(
    (category) => category.is_active
  ).length;

  const inactiveCategories = categories.filter(
    (category) => !category.is_active
  ).length;

  // Filter kategori
  const filteredCategories = useMemo(() => {
    return categories.filter((category) => {
      const matchesStatus =
        categoryStatus === "all" ||
        (categoryStatus === "active" && category.is_active) ||
        (categoryStatus === "inactive" && !category.is_active);

      const keyword = search.toLowerCase().trim();

      const matchesSearch =
        category.name.toLowerCase().includes(keyword) ||
        (category.description || "").toLowerCase().includes(keyword);

      return matchesStatus && matchesSearch;
    });
  }, [categories, categoryStatus, search]);

  // Modal tambah kategori
  function openCreateModal() {
    setEditingCategory(null);
    setForm(initialForm);
    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  // Modal edit kategori
  function openEditModal(category) {
    setEditingCategory(category);

    setForm({
      name: category.name || "",
      description: category.description || "",
    });

    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  function closeModal() {
    if (saving) return;

    setModalOpen(false);
    setEditingCategory(null);
    setForm(initialForm);
    setError("");
  }

  function handleFormChange(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  // Tambah dan edit kategori
  async function handleSubmit(event) {
    event.preventDefault();

    const name = form.name.trim();
    const description = form.description.trim();

    if (!name) {
      setError("Nama kategori wajib diisi.");
      return;
    }

    if (name.length > 100) {
      setError("Nama kategori maksimal 100 karakter.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const isEditing = Boolean(editingCategory);

      const response = await fetch(
        isEditing
          ? `/api/categories/${editingCategory.id}`
          : "/api/categories",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            name,
            description,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message ||
            (isEditing
              ? "Gagal memperbarui kategori."
              : "Gagal menambahkan kategori.")
        );
      }

      setModalOpen(false);
      setEditingCategory(null);
      setForm(initialForm);

      setSuccess(
        result.message ||
          (isEditing
            ? "Kategori berhasil diperbarui."
            : "Kategori berhasil ditambahkan.")
      );

      await fetchCategories();
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  }

  // Membuka confirmation modal
  function openStatusModal(category, action) {
    setError("");
    setStatusModal({
      open: true,
      category,
      action,
    });
  }

  // Menutup confirmation modal
  function closeStatusModal() {
    if (saving) return;

    setStatusModal({
      open: false,
      category: null,
      action: null,
    });
  }

  // Memproses aktivasi dan nonaktivasi
  async function handleStatusChange() {
    const { category, action } = statusModal;

    if (!category || !action || saving) return;

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const isActivating = action === "activate";

      const response = await fetch(
        `/api/categories/${category.id}`,
        {
          method: isActivating ? "PATCH" : "DELETE",
          ...(isActivating && {
            headers: {
              "Content-Type": "application/json",
            },
            body: JSON.stringify({
              is_active: true,
            }),
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Gagal mengubah status kategori."
        );
      }

      setStatusModal({
        open: false,
        category: null,
        action: null,
      });

      setSuccess(
        isActivating
          ? "Kategori berhasil diaktifkan kembali."
          : "Kategori berhasil dinonaktifkan."
      );

      await fetchCategories();
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Categories
          </h1>
          <p className="mt-1 text-sm text-gray-500">
            Kelola kategori produk pada inventaris Wardal.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          <span className="text-lg leading-none">+</span>
          Tambah Kategori
        </button>
      </div>

      {/* NOTIFICATION */}
      {success && (
        <div className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700">
          <span>{success}</span>
          <button
            type="button"
            onClick={() => setSuccess("")}
            className="ml-3 font-semibold"
          >
            ×
          </button>
        </div>
      )}

      {error && !modalOpen && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => setError("")}
            className="ml-3 font-semibold"
          >
            ×
          </button>
        </div>
      )}

      {/* STATISTICS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
        <StatCard
          title="Total Kategori"
          value={totalCategories}
          description="Seluruh kategori tersimpan"
        />

        <StatCard
          title="Kategori Aktif"
          value={activeCategories}
          description="Dapat digunakan pada produk"
        />

        <StatCard
          title="Kategori Nonaktif"
          value={inactiveCategories}
          description="Tidak tersedia untuk produk baru"
        />
      </div>

      {/* TABLE CONTAINER */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {/* TOOLBAR */}
        <div className="flex flex-col gap-4 border-b border-gray-200 p-4 lg:flex-row lg:items-center lg:justify-between">
          {/* FILTER */}
          <div className="flex flex-wrap gap-2">
            <StatusButton
              active={categoryStatus === "all"}
              onClick={() => setCategoryStatus("all")}
            >
              Semua ({totalCategories})
            </StatusButton>

            <StatusButton
              active={categoryStatus === "active"}
              onClick={() => setCategoryStatus("active")}
            >
              Aktif ({activeCategories})
            </StatusButton>

            <StatusButton
              active={categoryStatus === "inactive"}
              onClick={() => setCategoryStatus("inactive")}
            >
              Nonaktif ({inactiveCategories})
            </StatusButton>
          </div>

          {/* SEARCH */}
          <div className="w-full lg:max-w-xs">
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari kategori..."
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* TABLE */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[650px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-6 py-4 font-semibold">No.</th>
                <th className="px-6 py-4 font-semibold">
                  Nama Kategori
                </th>
                <th className="px-6 py-4 font-semibold">
                  Deskripsi
                </th>
                <th className="px-6 py-4 font-semibold">Status</th>
                <th className="px-6 py-4 text-right font-semibold">
                  Aksi
                </th>
              </tr>
            </thead>

            <tbody className="divide-y divide-gray-100">
              {loading ? (
                <tr>
                  <td
                    colSpan="5"
                    className="px-6 py-12 text-center text-gray-500"
                  >
                    Memuat data kategori...
                  </td>
                </tr>
              ) : filteredCategories.length === 0 ? (
                <tr>
                  <td
                    colSpan="5"
                    className="px-6 py-12 text-center"
                  >
                    <p className="font-medium text-gray-700">
                      Kategori tidak ditemukan
                    </p>
                    <p className="mt-1 text-xs text-gray-500">
                      Coba ubah pencarian atau filter kategori.
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCategories.map((category, index) => (
                  <tr
                    key={category.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="px-6 py-4 text-gray-500">
                      {index + 1}
                    </td>

                    <td className="px-6 py-4">
                      <p className="font-medium text-gray-900">
                        {category.name}
                      </p>
                    </td>

                    <td className="px-6 py-4 text-gray-600">
                      {category.description || (
                        <span className="italic text-gray-400">
                          Tidak ada deskripsi
                        </span>
                      )}
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          category.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {category.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>

                    {/* ACTION BUTTONS */}
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(category)}
                          className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                        >
                          Edit
                        </button>

                        {category.is_active ? (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(category, "deactivate")
                            }
                            className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                          >
                            Nonaktifkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(category, "activate")
                            }
                            className="rounded-md border border-green-200 px-3 py-1.5 text-xs font-medium text-green-600 transition hover:bg-green-50"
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

        {/* FOOTER */}
        {!loading && (
          <div className="border-t border-gray-200 px-6 py-4">
            <p className="text-xs text-gray-500">
              Menampilkan {filteredCategories.length} dari{" "}
              {categories.length} kategori.
            </p>
          </div>
        )}
      </div>

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  {editingCategory
                    ? "Edit Kategori"
                    : "Tambah Kategori"}
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  {editingCategory
                    ? "Perbarui informasi kategori."
                    : "Masukkan informasi kategori baru."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="text-2xl leading-none text-gray-400 hover:text-gray-700 disabled:opacity-50"
              >
                ×
              </button>
            </div>

            {error && (
              <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="category-name"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Nama Kategori <span className="text-red-500">*</span>
                </label>

                <input
                  id="category-name"
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleFormChange}
                  maxLength={100}
                  placeholder="Contoh: Elektronik"
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              <div>
                <label
                  htmlFor="category-description"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Deskripsi
                </label>

                <textarea
                  id="category-description"
                  name="description"
                  value={form.description}
                  onChange={handleFormChange}
                  rows={4}
                  placeholder="Masukkan deskripsi kategori..."
                  className="w-full resize-none rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {!editingCategory && (
                <p className="rounded-lg bg-blue-50 px-3 py-2 text-xs leading-5 text-blue-700">
                  Jika nama kategori yang dimasukkan sudah pernah
                  digunakan dan statusnya nonaktif, kategori lama
                  akan diaktifkan kembali.
                </p>
              )}

              <div className="flex justify-end gap-3 border-t border-gray-100 pt-4">
                <button
                  type="button"
                  onClick={closeModal}
                  disabled={saving}
                  className="rounded-md border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {saving
                    ? "Menyimpan..."
                    : editingCategory
                      ? "Simpan Perubahan"
                      : "Tambah Kategori"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* STATUS CONFIRMATION MODAL */}
      {statusModal.open && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="flex items-start gap-4">
              {/* ICON */}
              <div
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-full ${
                  statusModal.action === "activate"
                    ? "bg-green-100 text-green-600"
                    : "bg-red-100 text-red-600"
                }`}
              >
                {statusModal.action === "activate" ? (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M5 12l4 4L19 6"
                    />
                  </svg>
                ) : (
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                    strokeWidth={2}
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                )}
              </div>

              {/* CONTENT */}
              <div className="flex-1">
                <h2 className="text-lg font-bold text-gray-900">
                  {statusModal.action === "activate"
                    ? "Aktifkan Kategori?"
                    : "Nonaktifkan Kategori?"}
                </h2>

                <p className="mt-2 text-sm leading-6 text-gray-500">
                  {statusModal.action === "activate"
                    ? "Kategori ini akan diaktifkan kembali dan dapat digunakan pada produk."
                    : "Kategori ini akan dinonaktifkan dan tidak dapat dipilih untuk produk baru."}
                </p>

                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2.5">
                  <p className="text-xs text-gray-500">
                    Nama kategori
                  </p>

                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {statusModal.category?.name}
                  </p>
                </div>
              </div>
            </div>

            {/* MODAL BUTTONS */}
            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={closeStatusModal}
                disabled={saving}
                className="rounded-md border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition hover:bg-gray-50 disabled:opacity-50"
              >
                Batal
              </button>

              <button
                type="button"
                onClick={handleStatusChange}
                disabled={saving}
                className={`rounded-md px-4 py-2 text-sm font-medium text-white transition disabled:cursor-not-allowed disabled:opacity-50 ${
                  statusModal.action === "activate"
                    ? "bg-green-600 hover:bg-green-700"
                    : "bg-red-600 hover:bg-red-700"
                }`}
              >
                {saving
                  ? "Memproses..."
                  : statusModal.action === "activate"
                    ? "Ya, Aktifkan"
                    : "Ya, Nonaktifkan"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// STAT CARD
function StatCard({ title, value, description }) {
  return (
    <div className="rounded-xl border border-gray-200 bg-white p-5 shadow-sm">
      <p className="text-sm font-medium text-gray-500">
        {title}
      </p>

      <p className="mt-2 text-2xl font-bold text-gray-900">
        {value}
      </p>

      <p className="mt-1 text-xs text-gray-400">
        {description}
      </p>
    </div>
  );
}

// STATUS FILTER BUTTON
function StatusButton({ active, onClick, children }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-3 py-2 text-sm font-medium transition ${
        active
          ? "bg-blue-600 text-white"
          : "bg-gray-100 text-gray-600 hover:bg-gray-200"
      }`}
    >
      {children}
    </button>
  );
}
