# Wardal Inventory

Aplikasi web manajemen inventaris untuk UMKM. Wardal dibangun menggunakan Next.js App Router, React, JavaScript, Tailwind CSS, PostgreSQL, dan `pg` (tanpa ORM).

## Teknologi

- Next.js 16 dan React 19
- JavaScript
- Tailwind CSS 4
- PostgreSQL
- node-postgres (`pg`)
- JWT session menggunakan `jose`
- Password hashing menggunakan `bcryptjs`

## Fitur

- Autentikasi dan manajemen pengguna dengan role `ADMIN` dan `STAFF`
- Kategori, produk, dan supplier
- Pembelian dan penerimaan barang
- Pengeluaran stok dan stock opname
- Riwayat pergerakan stok
- Dashboard dan laporan inventaris, pembelian, penerimaan, pengeluaran, serta stock opname

## Persyaratan

- Node.js 20.9 atau lebih baru (sesuaikan dengan persyaratan versi Next.js yang digunakan)
- npm
- PostgreSQL 14 atau lebih baru

## Instalasi lokal

1. Clone repository dan masuk ke folder project.
2. Install dependency:

   ```bash
   npm install
   ```

3. Salin `.env.example` menjadi `.env.local`.
4. Isi `DATABASE_URL` sesuai konfigurasi PostgreSQL lokal.
5. Buat secret autentikasi acak. Contoh:

   ```bash
   node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
   ```

6. Tempel hasilnya ke `AUTH_SECRET` di `.env.local`.
7. Buat database PostgreSQL bernama `wardal` (atau sesuaikan nama pada `DATABASE_URL`).

## Instalasi Database

Untuk database kosong, jalankan seluruh schema:

```bash
psql -d wardal -f database/schema.sql
```

Alternatifnya, buka `database/schema.sql` melalui pgAdmin Query Tool dan jalankan seluruh isinya pada database yang benar.


## Menjalankan aplikasi

Mode development:

```bash
npm run dev
```

Buka `http://localhost:3000`.

Mode production:

```bash
npm run build
npm run start
```

## Role dan keamanan

- `ADMIN`: mengelola pengguna dan data master serta mengakses endpoint administratif.
- `STAFF`: mengakses fitur operasional sesuai proteksi pada masing-masing API.
- Sistem mencegah perubahan role atau penonaktifan ADMIN aktif terakhir.
- Cookie sesi menggunakan `httpOnly`, `sameSite=lax`, dan `secure` saat `NODE_ENV=production`.
- `AUTH_SECRET` wajib diisi dan harus berupa secret acak yang kuat. Jangan commit `.env.local` ke Git.
- Perubahan password meningkatkan `token_version` sehingga sesi lama pengguna tersebut tidak lagi berlaku.