"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { apiFetch } from "@/lib/api-client";

const initialForm = {
  name: "",
  email: "",
  password: "",
  role: "STAFF",
};

const LIMIT = 10;
const SEARCH_DEBOUNCE_MS = 300;
const NAME_MAX_LENGTH = 120;
const EMAIL_MAX_LENGTH = 255;
const PASSWORD_MIN_LENGTH = 12;
// bcrypt hanya membaca 72 byte pertama, sisanya terpotong tanpa peringatan.
const PASSWORD_MAX_BYTES = 72;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function getPasswordError(password, label) {
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `${label} minimal ${PASSWORD_MIN_LENGTH} karakter.`;
  }

  if (new TextEncoder().encode(password).length > PASSWORD_MAX_BYTES) {
    return `${label} terlalu panjang (maksimal ${PASSWORD_MAX_BYTES} byte).`;
  }

  return "";
}

export default function UsersPage() {
  const [users, setUsers] = useState([]);
  // searchInput = isi kolom pencarian, search = nilai yang sudah di-debounce untuk request.
  const [searchInput, setSearchInput] = useState("");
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
  const [formError, setFormError] = useState("");
  const [statusError, setStatusError] = useState("");
  const [showPassword, setShowPassword] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState(null);
  const [form, setForm] = useState(initialForm);

  const [statusModal, setStatusModal] = useState({
    open: false,
    user: null,
    action: null,
  });

  // Mengambil data pengguna. Request lama dibatalkan agar hasil lama
  // tidak menimpa hasil yang lebih baru.
  const fetchUsers = useCallback(
    async (signal) => {
      try {
        setLoading(true);
        setError("");

        const params = new URLSearchParams({
          page: String(page),
          limit: String(LIMIT),
        });

        if (search) {
          params.set("search", search);
        }

        const result = await apiFetch(`/api/users?${params.toString()}`, {
          signal,
        });

        const rows = Array.isArray(result.data) ? result.data : [];
        const total = result.pagination?.total ?? result.total ?? rows.length;
        const totalPages =
          result.pagination?.total_pages ??
          Math.max(Math.ceil(total / LIMIT), 1);

        // Data berkurang sehingga halaman ini sudah tidak ada: pindah ke halaman terakhir.
        if (page > totalPages) {
          setPage(totalPages);
          return;
        }

        setUsers(rows);
        setPagination({ page, limit: LIMIT, total, total_pages: totalPages });
      } catch (err) {
        if (err.name === "AbortError") return;

        setError(err.message || "Terjadi kesalahan saat mengambil pengguna.");
      } finally {
        if (!signal?.aborted) {
          setLoading(false);
        }
      }
    },
    [page, search]
  );

  useEffect(() => {
    const controller = new AbortController();
    fetchUsers(controller.signal);

    return () => controller.abort();
  }, [fetchUsers]);

  // Pencarian ditunda agar tidak mengirim request di setiap ketukan.
  useEffect(() => {
    const next = searchInput.trim();
    if (next === search) return;

    const timer = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);

    return () => clearTimeout(timer);
  }, [searchInput, search]);

  // Pesan sukses hilang otomatis.
  useEffect(() => {
    if (!success) return;

    const timer = setTimeout(() => setSuccess(""), 5000);
    return () => clearTimeout(timer);
  }, [success]);

  // Modal: tutup dengan Escape dan kunci scroll halaman di belakangnya.
  useEffect(() => {
    if (!modalOpen && !statusModal.open) return;

    function handleKeyDown(event) {
      if (event.key !== "Escape") return;

      if (statusModal.open) {
        closeStatusModal();
      } else {
        closeModal();
      }
    }

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleKeyDown);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modalOpen, statusModal.open, saving]);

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
    setFormError("");
    setShowPassword(false);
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

    setFormError("");
    setShowPassword(false);
    setSuccess("");
    setModalOpen(true);
  }

  // Menutup modal tambah/edit
  function closeModal() {
    if (saving) return;

    setModalOpen(false);
    setEditingUser(null);
    setForm(initialForm);
    setFormError("");
    setShowPassword(false);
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

    if (saving) return;

    const name = form.name.trim();
    const email = form.email.trim().toLowerCase();
    const password = form.password;
    const role = form.role;
    const isEditing = Boolean(editingUser);

    if (!name || !email) {
      setFormError("Nama dan email wajib diisi.");
      return;
    }

    if (!EMAIL_PATTERN.test(email)) {
      setFormError("Format email tidak valid.");
      return;
    }

    // Saat edit, password hanya diperiksa jika diisi.
    if (!isEditing || password) {
      const passwordError = getPasswordError(
        password,
        isEditing ? "Password baru" : "Password"
      );

      if (passwordError) {
        setFormError(passwordError);
        return;
      }
    }

    try {
      setSaving(true);
      setFormError("");
      setSuccess("");

      const payload = { name, email, role };

      // Password hanya dikirim jika diisi.
      if (password) {
        payload.password = password;
      }

      const result = await apiFetch(
        isEditing ? `/api/users/${editingUser.id}` : "/api/users",
        {
          method: isEditing ? "PATCH" : "POST",
          json: payload,
        }
      );

      setModalOpen(false);
      setEditingUser(null);
      setForm(initialForm);
      setShowPassword(false);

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
      setFormError(err.message || "Terjadi kesalahan.");
    } finally {
      setSaving(false);
    }
  }

  // Membuka modal konfirmasi status
  function openStatusModal(user, action) {
    setStatusError("");

    setStatusModal({
      open: true,
      user,
      action,
    });
  }

  // Menutup modal konfirmasi status
  function closeStatusModal() {
    if (saving) return;

    setStatusError("");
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
      setStatusError("");
      setSuccess("");

      const isActivating = action === "activate";

      const result = await apiFetch(`/api/users/${user.id}`, {
        method: "PATCH",
        json: { is_active: isActivating },
      });

      setStatusModal({
        open: false,
        user: null,
        action: null,
      });

      setSuccess(
        result.message ||
          (isActivating
            ? "Pengguna berhasil diaktifkan."
            : "Pengguna berhasil dinonaktifkan.")
      );

      await fetchUsers();
    } catch (err) {
      // Ditampilkan di dalam modal agar pengguna melihat alasannya.
      setStatusError(err.message || "Terjadi kesalahan.");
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
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white transition hover:bg-blue-700 cursor-pointer"
        >
          <span className="text-lg leading-none">+</span>
          Tambah Pengguna
        </button>
      </div>

      {/* NOTIFICATION */}
      {success && (
        <div
          role="status"
          className="flex items-center justify-between rounded-lg border border-green-200 bg-green-50 px-4 py-3 text-sm text-green-700"
        >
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

      {error && (
        <div
          role="alert"
          className="flex items-center justify-between rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
        >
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
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              maxLength={100}
              aria-label="Cari pengguna"
              placeholder="Cari nama atau email..."
              className="w-full rounded-lg border border-gray-300 px-4 py-2.5 text-sm text-gray-700 outline-none transition placeholder:text-gray-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
            />
          </div>
        </div>

        {/* TABLE */}
        <div
          className={`overflow-x-auto transition-opacity ${
            loading && users.length > 0 ? "opacity-60" : ""
          }`}
          aria-busy={loading}
        >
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
              {loading && users.length === 0 ? (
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
                          aria-label={`Edit ${user.name}`}
                          className="rounded-md border border-gray-200 px-3 py-1.5 text-xs font-medium text-gray-700 transition hover:bg-gray-50 cursor-pointer"
                        >
                          Edit
                        </button>

                        {user.is_active ? (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(user, "deactivate")
                            }
                            aria-label={`Nonaktifkan ${user.name}`}
                            className="rounded-md border border-red-200 px-3 py-1.5 text-xs font-medium text-red-600 transition hover:bg-red-50 cursor-pointer"
                          >
                            Nonaktifkan
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() =>
                              openStatusModal(user, "activate")
                            }
                            aria-label={`Aktifkan ${user.name}`}
                            className="rounded-md border border-green-200 px-3 py-1.5 text-xs font-medium text-green-600 transition hover:bg-green-50 cursor-pointer"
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
              className="rounded-md border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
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
              className="rounded-md border border-gray-200 px-3 py-2 text-xs font-medium text-gray-700 transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      </div>

      {/* CREATE / EDIT MODAL */}
      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-black/40 p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="user-modal-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2
                  id="user-modal-title"
                  className="text-lg font-bold text-gray-900"
                >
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
                className="text-3xl leading-none text-gray-400 hover:text-gray-700 disabled:opacity-50 cursor-pointer"
                aria-label="Tutup modal"
              >
                ×
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {formError}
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
                  autoFocus
                  value={form.name}
                  onChange={handleFormChange}
                  maxLength={NAME_MAX_LENGTH}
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
                  maxLength={EMAIL_MAX_LENGTH}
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
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={form.password}
                  onChange={handleFormChange}
                  minLength={PASSWORD_MIN_LENGTH}
                  autoComplete="new-password"
                  placeholder={
                    editingUser
                      ? "Kosongkan jika tidak diubah"
                      : "Minimal 12 karakter"
                  }
                  required={!editingUser}
                  className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm outline-none transition focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
                />

                <label className="mt-2 flex cursor-pointer items-center gap-2 text-xs text-gray-500">
                  <input
                    type="checkbox"
                    checked={showPassword}
                    onChange={(event) => setShowPassword(event.target.checked)}
                  />
                  Tampilkan password
                </label>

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
                  className="rounded-md border border-gray-200 px-4 py-2 text-sm font-medium text-gray-700 transition cursor-pointer hover:bg-gray-50 disabled:opacity-50"
                >
                  Batal
                </button>

                <button
                  type="submit"
                  disabled={saving}
                  className="rounded-md bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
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
          <div
            role="alertdialog"
            aria-modal="true"
            aria-labelledby="status-modal-title"
            className="w-full max-w-md rounded-xl bg-white p-6 shadow-xl"
          >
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
                <h2
                  id="status-modal-title"
                  className="text-lg font-bold text-gray-900"
                >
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

            {statusError && (
              <div
                role="alert"
                className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700"
              >
                {statusError}
              </div>
            )}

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
