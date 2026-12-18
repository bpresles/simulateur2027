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

type NoticeHeading = { year: number; month: number } | undefined

/** Mois et année d'un titre de section (« Octobre 2026 ») ; undefined si illisible. */
function parseHeading(raw: string): NoticeHeading {
  const h = plain(text(raw)).match(/([a-z]+)\s+(\d{4})/)
  return h && month(h[1]!) >= 0 ? { year: Number(h[2]), month: month(h[1]!) } : undefined
}

/** Notice d'un lien, datée d'après le jour qui termine son titre et le mois de la section ; undefined si illisible. */
function parseNotice(heading: NoticeHeading, href: string, rawTitle: string): NoticeEntry | undefined {
  const title = text(rawTitle)
  const day = plain(title).match(/(\d{1,2})(?:er)?\s+([a-z]+)$/)
  const dayMonth = day ? month(day[2]!) : -1
  if (!heading || !day || dayMonth < 0) return undefined
  const date = isoDate(heading.year - (dayMonth > heading.month + 1 ? 1 : 0), dayMonth, Number(day[1]))
  return date ? { title, url: new URL(href, FEEDS.notices.url).href, date } : undefined
}

/**
 * Notices de la liste de la Commission, rangées sous des titres de mois (« Octobre 2026 ») ; le jour de
 * publication termine le titre de chaque notice. Une notice de décembre listée en janvier tombe l'année
 * précédente.
 */
export function parseNoticeIndex(html: string): NoticeEntry[] {
  const entries: NoticeEntry[] = []
  let heading: NoticeHeading
  for (const m of html.matchAll(
    /<h2[^>]*notices-mois-titre[^>]*>([^<]*)<\/h2>|<a href="([^"]*\/notices\/medias\/fichiers\/add\/\d+)"[^>]*>([^<]*)<\/a>/g,
  )) {
    if (m[1] !== undefined) {
      heading = parseHeading(m[1])
      continue
    }
    const entry = parseNotice(heading, m[2]!, m[3]!)
    if (entry) entries.push(entry)
  }
  return entries
}
