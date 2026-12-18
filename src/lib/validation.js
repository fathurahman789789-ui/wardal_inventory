// Helper validasi input API agar format data konsisten di seluruh endpoint.
export const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i

export function isValidUUID(value) {
  return typeof value === 'string' && UUID_REGEX.test(value)
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || year > 9999 || month < 1 || month > 12 || day < 1) return false
  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysPerMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  return day <= daysPerMonth[month - 1]
}

export function parsePagination(searchParams, defaults = {}) {
  const rawPage = searchParams.get('page')
  const rawLimit = searchParams.get('limit')
  const page = rawPage === null ? (defaults.page ?? 1) : Number(rawPage)
  const limit = rawLimit === null ? (defaults.limit ?? 10) : Number(rawLimit)
  const search = (searchParams.get('search') || '').trim()
  if (!Number.isSafeInteger(page) || page < 1) return { error: 'Parameter page harus bilangan bulat minimal 1' }
  if (!Number.isSafeInteger(limit) || limit < 1 || limit > 100) return { error: 'Parameter limit harus bilangan bulat antara 1 sampai 100' }
  if (search.length > 100) return { error: 'Parameter search maksimal 100 karakter' }
  return { page, limit, offset: (page - 1) * limit, search }
}

export function validateDateRange(startDate, endDate) {
  if (startDate && !isValidDate(startDate)) return 'Tanggal awal tidak valid. Gunakan YYYY-MM-DD.'
  if (endDate && !isValidDate(endDate)) return 'Tanggal akhir tidak valid. Gunakan YYYY-MM-DD.'
  if (startDate && endDate && startDate > endDate) return 'Tanggal awal tidak boleh melebihi tanggal akhir.'
  return null
}
