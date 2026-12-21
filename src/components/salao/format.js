import { DAYS, MONTHS } from '../../lib/constants'

export function toLocalISODate(date) {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function parseISODate(iso) {
  if (!iso) return new Date()
  const [y, m, d] = String(iso).slice(0, 10).split('-').map(Number)
  return new Date(y, (m || 1) - 1, d || 1)
}

export function formatBRL(val) {
  return Number(val ?? 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  })
}

export function formatDateLong(date) {
  return `${DAYS[date.getDay()]}, ${date.getDate()} de ${MONTHS[date.getMonth()]}`
}

export function formatDateCurta(iso) {
  if (!iso) return ''
  const dt = parseISODate(iso)
  return `${String(dt.getDate()).padStart(2, '0')}/${String(dt.getMonth() + 1).padStart(2, '0')}`
}

export function formatPhoneDisplay(digits) {
  const d = (digits ?? '').replace(/\D/g, '')
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`
  return d
}

export function buildWhatsAppUrl(phone, text = '') {
  const clean = (phone ?? '').replace(/\D/g, '')
  if (!clean) return '#'
  const base = `https://wa.me/55${clean}`
  return text ? `${base}?text=${encodeURIComponent(text)}` : base
}
