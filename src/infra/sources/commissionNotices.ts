// Liste des notices de la Commission des sondages (page HTML).
import type { NoticeEntry } from '../../domain/sync/links'
import { FEEDS } from '../../domain/sync/sourceCatalog'
import { isoDate, month } from './frenchDates'
import { text } from './markup'

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/**
 * Notices de la liste de la Commission, rangées sous des titres de mois (« Octobre 2026 ») ; le jour de
 * publication termine le titre de chaque notice. Une notice de décembre listée en janvier tombe l'année
 * précédente.
 */
export function parseNoticeIndex(html: string): NoticeEntry[] {
  const entries: NoticeEntry[] = []
  let heading: { year: number; month: number } | undefined
  for (const m of html.matchAll(
    /<h2[^>]*notices-mois-titre[^>]*>([^<]*)<\/h2>|<a href="([^"]*\/notices\/medias\/fichiers\/add\/\d+)"[^>]*>([^<]*)<\/a>/g,
  )) {
    if (m[1] !== undefined) {
      const h = plain(text(m[1])).match(/([a-z]+)\s+(\d{4})/)
      heading = h && month(h[1]!) >= 0 ? { year: Number(h[2]), month: month(h[1]!) } : undefined
      continue
    }
    const title = text(m[3]!)
    const day = plain(title).match(/(\d{1,2})(?:er)?\s+([a-z]+)$/)
    const dayMonth = day ? month(day[2]!) : -1
    if (!heading || !day || dayMonth < 0) continue
    const date = isoDate(heading.year - (dayMonth > heading.month + 1 ? 1 : 0), dayMonth, Number(day[1]))
    if (date) entries.push({ title, url: new URL(m[2]!, FEEDS.notices.url).href, date })
  }
  return entries
}
