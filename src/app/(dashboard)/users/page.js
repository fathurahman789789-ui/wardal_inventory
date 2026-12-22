"use client";

import { useCallback, useEffect, useMemo, useState } from "react";

const initialForm = {
  name: "",
  email: "",
  password: "",
  role: "STAFF",
};

const LIMIT = 10;

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);

  const [pagination, setPagination] = useState({
    page: 1,
    limit: LIMIT,
    total: 0,
    total_pages: 1,
  });

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [statusModal, setStatusModal] = useState({
    open: false,
    user: null,
    action: null,
  });

  // Mengambil data pengguna
  const fetchUsers = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const params = new URLSearchParams({
        page: String(page),
        limit: String(LIMIT),
      });

      if (search.trim()) {
        params.set("search", search.trim());
      }

      const response = await fetch(`/api/users?${params.toString()}`);
      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Gagal mengambil data pengguna."
        );
      }

      setUsers(Array.isArray(result.data) ? result.data : []);

      if (result.pagination) {
        setPagination(result.pagination);
      } else {
        // Fallback jika API masih mengembalikan total tanpa pagination.
        setPagination({
          page,
          limit: LIMIT,
          total: result.total ?? result.data?.length ?? 0,
          total_pages: 1,
        });
      }
    } catch (err) {
      setError(err.message || "Terjadi kesalahan saat mengambil pengguna.");
    } finally {
      setLoading(false);
    }
  }, [page, search]);

  useEffect(() => {
    fetchUsers();
  }, [fetchUsers]);

  // Statistik berdasarkan data halaman yang sedang ditampilkan.
  const adminCount = useMemo(
    () => users.filter((user) => user.role === "ADMIN").length,
    [users]
  );

  const staffCount = useMemo(
    () => users.filter((user) => user.role === "STAFF").length,
    [users]
  );

  const activeCount = useMemo(
    () => users.filter((user) => user.is_active).length,
    [users]
  );

  const inactiveCount = useMemo(
    () => users.filter((user) => !user.is_active).length,
    [users]
  );

  // Membuka modal tambah
  function openCreateModal() {
    setEditingUser(null);
    setForm(initialForm);
    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  // Membuka modal edit
  function openEditModal(user) {
    setEditingUser(user);

    setForm({
      name: user.name || "",
      email: user.email || "",
      password: "",
      role: user.role || "STAFF",
    });

    setError("");
    setSuccess("");
    setModalOpen(true);
  }

  // Menutup modal tambah/edit
  function closeModal() {
    if (saving) return;

    setModalOpen(false);
    setEditingUser(null);
    setForm(initialForm);
    setError("");
  }

  // Mengubah input form
  function handleFormChange(event) {
    const { name, value } = event.target;

    setForm((previous) => ({
      ...previous,
      [name]: value,
    }));
  }

  // Tambah dan edit pengguna
  async function handleSubmit(event) {
    event.preventDefault();

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const password = form.password;
    const role = form.role;

    if (!name || !email) {
      setError("Nama dan email wajib diisi.");
      return;
    }

    if (!editingUser && password.length < 12) {
      setError("Password minimal 12 karakter.");
      return;
    }

    if (editingUser && password && password.length < 12) {
      setError("Password baru minimal 12 karakter.");
      return;
    }

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const isEditing = Boolean(editingUser);

      const payload = {
        name,
        email,
        role,
      };

      // Password hanya dikirim jika diisi.
      if (password) {
        payload.password = password;
      }

      const response = await fetch(
        isEditing
          ? `/api/users/${editingUser.id}`
          : "/api/users",
        {
          method: isEditing ? "PATCH" : "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify(payload),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message ||
            (isEditing
              ? "Gagal memperbarui pengguna."
              : "Gagal menambahkan pengguna.")
        );
      }

      setModalOpen(false);
      setEditingUser(null);
      setForm(initialForm);

      setSuccess(
        result.message ||
          (isEditing
            ? "Pengguna berhasil diperbarui."
            : "Pengguna berhasil ditambahkan.")
      );

      // Jika pengguna baru ditambahkan, kembali ke halaman pertama.
      if (!isEditing && page !== 1) {
        setPage(1);
      } else {
        await fetchUsers();
      }
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  }

  // Membuka modal konfirmasi status
  function openStatusModal(user, action) {
    setError("");

    setStatusModal({
      open: true,
      user,
      action,
    });
  }

  // Menutup modal konfirmasi status
  function closeStatusModal() {
    if (saving) return;

    setStatusModal({
      open: false,
      user: null,
      action: null,
    });
  }

  // Memproses aktivasi dan nonaktivasi pengguna
  async function handleStatusChange() {
    const { user, action } = statusModal;

    if (!user || !action || saving) return;

    try {
      setSaving(true);
      setError("");
      setSuccess("");

      const isActivating = action === "activate";

      const response = await fetch(
        `/api/users/${user.id}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            is_active: isActivating,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success === false) {
        throw new Error(
          result.message || "Gagal mengubah status pengguna."
        );
      }

      setStatusModal({
        open: false,
        user: null,
        action: null,
      });

      setSuccess(
        isActivating
          ? "Pengguna berhasil diaktifkan."
          : "Pengguna berhasil dinonaktifkan."
      );

      await fetchUsers();
    } catch (err) {
      setError(err.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  }

  // Navigasi pagination
  function goToPage(nextPage) {
    if (
      nextPage < 1 ||
      nextPage > pagination.total_pages ||
      nextPage === page
    ) {
      return;
    }

    setPage(nextPage);
  }

  // Mengubah pencarian dan kembali ke halaman pertama
  function handleSearchChange(event) {
    setSearch(event.target.value);
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* HEADER */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">
            Users
          </h1>

          <p className="mt-1 text-sm text-gray-500">
            Kelola akun pengguna dan hak akses Wardal Inventory.
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700"
        >
          <span className="text-lg leading-none">+</span>
          Tambah Pengguna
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
            aria-label="Tutup pesan sukses"
          >
            ×
          </button>
        </div>
      )}

      {error && !modalOpen && !statusModal.open && (
        <div className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700">
          <span>{error}</span>

          <button
            type="button"
            onClick={() => setError("")}
            className="ml-3 font-semibold"
            aria-label="Tutup pesan error"
          >
            ×
          </button>
        </div>
      )}

      {/* STATISTICS */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title="Total Pengguna"
          value={pagination.total}
          description="Seluruh akun terdaftar"
        />

        <StatCard
          title="Admin"
          value={adminCount}
          description="Admin pada halaman ini"
        />

        <StatCard
          title="Staff"
          value={staffCount}
          description="Staff pada halaman ini"
        />

        <StatCard
          title="Pengguna Aktif"
          value={activeCount}
          description={`${inactiveCount} nonaktif pada halaman ini`}
        />
      </div>

      {/* TABLE CONTAINER */}
      <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
        {/* TOOLBAR */}
        <div className="flex flex-col gap-4 border-b border-gray-200 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="font-semibold text-gray-900">
              Daftar Pengguna
            </h2>

            <p className="mt-1 text-xs text-gray-500">
              Kelola akun dan status pengguna.
            </p>
          </div>

          <div className="w-full sm:max-w-xs">
            <input
              type="text"
              value={search}
              onChange={handleSearchChange}
              placeholder="Cari nama atau email..."
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* TABLE */}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[750px] text-left text-sm">
            <thead className="bg-gray-50 text-xs uppercase text-gray-500">
              <tr>
                <th className="px-6 py-4 font-semibold">No.</th>
                <th className="px-6 py-4 font-semibold">Pengguna</th>
                <th className="px-6 py-4 font-semibold">Email</th>
                <th className="px-6 py-4 font-semibold">Role</th>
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
                    colSpan="6"
                    className="px-6 py-12 text-center text-gray-500"
                  >
                    Memuat data pengguna...
                  </td>
                </tr>
              ) : users.length === 0 ? (
                <tr>
                  <td
                    colSpan="6"
                    className="px-6 py-12 text-center"
                  >
                    <p className="font-medium text-gray-700">
                      Pengguna tidak ditemukan
                    </p>

                    <p className="mt-1 text-xs text-gray-500">
                      Coba ubah kata kunci pencarian.
                    </p>
                  </td>
                </tr>
              ) : (
                users.map((user, index) => (
                  <tr
                    key={user.id}
                    className="transition hover:bg-gray-50"
                  >
                    <td className="px-6 py-4 text-gray-500">
                      {(page - 1) * LIMIT + index + 1}
                    </td>

                    <td className="px-6 py-4">
                      <p className="font-medium text-gray-900">
                        {user.name}
                      </p>
                    </td>

                    <td className="px-6 py-4 text-gray-600">
                      {user.email}
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          user.role === "ADMIN"
                            ? "bg-purple-100 text-purple-700"
                            : "bg-blue-100 text-blue-700"
                        }`}
                      >
                        {user.role}
                      </span>
                    </td>

                    <td className="px-6 py-4">
                      <span
                        className={`inline-flex rounded-full px-2.5 py-1 text-xs font-medium ${
                          user.is_active
                            ? "bg-green-100 text-green-700"
                            : "bg-red-100 text-red-700"
                        }`}
                      >
                        {user.is_active ? "Aktif" : "Nonaktif"}
                      </span>
                    </td>

                    {/* ACTION BUTTONS */}
                    <td className="px-6 py-4">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => openEditModal(user)}
                          className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50"
                        >
                          Edit
                        </button>

                        {user.is_active ? (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(user, "deactivate")
                            }
                            className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50"
                          >
                            Nonaktifkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(user, "activate")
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

        {/* PAGINATION */}
        <div className="flex flex-col gap-3 border-t border-gray-200 px-6 py-4 sm:flex-row sm:items-center sm:justify-between">
          <p className="text-xs text-gray-500">
            Menampilkan{" "}
            {pagination.total === 0
              ? 0
              : (page - 1) * LIMIT + 1}
            {" - "}
            {Math.min(page * LIMIT, pagination.total)}
            {" dari "}
            {pagination.total} pengguna
          </p>

          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => goToPage(page - 1)}
              disabled={page <= 1 || loading}
              className="rounded-md border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Sebelumnya
            </button>

            <span className="px-2 text-xs text-gray-600">
              Halaman {page} dari {pagination.total_pages || 1}
            </span>

            <button
              type="button"
              onClick={() => goToPage(page + 1)}
              disabled={
                page >= (pagination.total_pages || 1) || loading
              }
              className="rounded-md border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 className="text-lg font-bold text-gray-900">
                  {editingUser
                    ? "Edit Pengguna"
                    : "Tambah Pengguna"}
                </h2>

                <p className="mt-1 text-sm text-gray-500">
                  {editingUser
                    ? "Perbarui informasi akun pengguna."
                    : "Masukkan informasi akun pengguna baru."}
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                disabled={saving}
                className="text-2xl leading-none text-gray-400 hover:text-gray-700 disabled:opacity-50"
                aria-label="Tutup modal"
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
              {/* NAME */}
              <div>
                <label
                  htmlFor="user-name"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Nama Lengkap <span className="text-red-500">*</span>
                </label>

                <input
                  id="user-name"
                  type="text"
                  name="name"
                  value={form.name}
                  onChange={handleFormChange}
                  maxLength={120}
                  placeholder="Masukkan nama lengkap"
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* EMAIL */}
              <div>
                <label
                  htmlFor="user-email"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Email <span className="text-red-500">*</span>
                </label>

                <input
                  id="user-email"
                  type="email"
                  name="email"
                  value={form.email}
                  onChange={handleFormChange}
                  maxLength={255}
                  placeholder="nama@email.com"
                  required
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />
              </div>

              {/* PASSWORD */}
              <div>
                <label
                  htmlFor="user-password"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Password{" "}
                  {!editingUser && (
                    <span className="text-red-500">*</span>
                  )}
                </label>

                <input
                  id="user-password"
                  type="password"
                  name="password"
                  value={form.password}
                  onChange={handleFormChange}
                  minLength={12}
                  autoComplete="new-password"
                  placeholder={
                    editingUser
                      ? "Kosongkan jika tidak diubah"
                      : "Minimal 12 karakter"
                  }
                  required={!editingUser}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                <p className="mt-1 text-xs text-gray-400">
                  {editingUser
                    ? "Isi hanya jika ingin mengganti password."
                    : "Password minimal 12 karakter."}
                </p>
              </div>

              {/* ROLE */}
              <div>
                <label
                  htmlFor="user-role"
                  className="mb-1.5 block text-sm font-medium text-gray-700"
                >
                  Role <span className="text-red-500">*</span>
                </label>

                <select
                  id="user-role"
                  name="role"
                  value={form.role}
                  onChange={handleFormChange}
                  required
                  className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                >
                  <option value="STAFF">Staff</option>
                  <option value="ADMIN">Admin</option>
                </select>

                <p className="mt-1 text-xs text-gray-400">
                  Admin memiliki akses pengelolaan pengguna dan fitur
                  administrasi.
                </p>
              </div>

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
                    : editingUser
                      ? "Simpan Perubahan"
                      : "Tambah Pengguna"}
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
                    ? "Aktifkan Pengguna?"
                    : "Nonaktifkan Pengguna?"}
                </h2>

                <p className="mt-2 text-sm leading-6 text-gray-500">
                  {statusModal.action === "activate"
                    ? "Pengguna ini akan dapat login dan menggunakan sistem kembali."
                    : "Pengguna ini tidak akan dapat login ke Wardal Inventory setelah dinonaktifkan."}
                </p>

                <div className="mt-3 rounded-lg bg-gray-50 px-3 py-2.5">
                  <p className="text-xs text-gray-500">
                    Nama pengguna
                  </p>

                  <p className="mt-1 text-sm font-semibold text-gray-900">
                    {statusModal.user?.name}
                  </p>

                  <p className="mt-1 text-xs text-gray-500">
                    {statusModal.user?.email}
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
