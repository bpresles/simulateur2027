// Liens de chaque sondage au-delà de la page Wikipedia : synthèse publiée par l'institut (repérée dans le flux
// de ses publications) et notice déposée à la Commission des sondages (repérée dans la liste des notices).
import type { Poll, PollSource, SecondRoundPoll } from '../shared/types'
import { canonicalInstitute, knownInstitute } from '../polls/identity'
import { SYNTHESES } from './sourceCatalog'

/** Une notice de la liste de la Commission (« 10324 Pres IV ELABE 17 octobre ») et son jour de publication. */
export interface NoticeEntry {
  title: string
  url: string
  date: string
}

/** Une publication du flux d'un institut. */
export interface FeedItem {
  title: string
  url: string
  date: string
}

/** Notices et publications récentes des instituts (nom harmonisé) ; vides si leur site était injoignable. */
export interface LinkSources {
  notices: NoticeEntry[]
  publications: Record<string, FeedItem[]>
}

export const NO_LINKS: LinkSources = { notices: [], publications: {} }

export const SYNTHESIS_LABEL = 'Synthèse de l’institut'
export const NOTICE_LABEL = 'Notice (Commission des sondages)'

/** Délai maximal entre la fin du terrain et la publication de la synthèse ou de la notice. */
const PUBLICATION_DAYS = 10

const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

const addDays = (iso: string, days: number) =>
  new Date(Date.parse(iso) + days * 86_400_000).toISOString().slice(0, 10)

/** Publié après la fin du terrain, dans le délai habituel. */
const publishedAfter = (date: string, poll: Pick<Poll, 'fieldwork'>) =>
  date >= poll.fieldwork.end && date <= addDays(poll.fieldwork.end, PUBLICATION_DAYS)

const earliest = <T extends { date: string }>(items: T[]) =>
  [...items].sort((a, b) => a.date.localeCompare(b.date))[0]

// ——— Notices de la Commission des sondages ———

/** Notice d'intentions de vote à la présidentielle : « Pres IV … », « Pres Presitrack … ». */
export function isVotingIntentionNotice(title: string): boolean {
  const t = plain(title)
  return (
    /^\d+\s+pres\b/.test(t) &&
    /\biv\b|intentions? de vote|presitrack|barometre (de l.)?(election )?presidentielle/.test(t)
  )
}

/** Notice d'intentions de vote de l'institut publiée le plus tôt après la fin du terrain. */
export function findNotice(poll: Pick<Poll, 'institute' | 'fieldwork'>, notices: NoticeEntry[]): NoticeEntry | undefined {
  const institute = canonicalInstitute(poll.institute)
  return earliest(
    notices.filter(
      (n) =>
        knownInstitute(n.title) === institute &&
        isVotingIntentionNotice(n.title) &&
        publishedAfter(n.date, poll),
    ),
  )
}

/**
 * Rattache une notice officielle de la Commission des sondages aux duels de 2nd tour qui pointent encore vers
 * Wikipedia ou un article de presse : vérifie d'abord la notice du sondage de 1er tour correspondant (même
 * institut et même date de fin de terrain), puis la liste officielle des notices.
 */
export function addSecondRoundNotices(
  duels: SecondRoundPoll[],
  firstRoundPolls: Poll[],
  notices: NoticeEntry[],
): SecondRoundPoll[] {
  const noticeByWave = new Map<string, string>()
  for (const p of firstRoundPolls) {
    const notice = p.sources.find((s) => s.kind === 'notice' || /commission-des-sondages\.fr/.test(s.url))
    if (notice) noticeByWave.set(`${canonicalInstitute(p.institute)}|${p.fieldwork.end}`, notice.url)
  }
  return duels.map((d) => {
    if (/commission-des-sondages\.fr/.test(d.url)) return d
    const key = `${canonicalInstitute(d.institute)}|${d.fieldwork.end}`
    const waveNotice = noticeByWave.get(key)
    if (waveNotice) return { ...d, url: waveNotice }
    const direct = findNotice(d, notices)
    return direct ? { ...d, url: direct.url } : d
  })
}

// ——— Synthèses des instituts ———

/** Synthèse d'intentions de vote publiée par l'institut le plus tôt après la fin du terrain. */
export function findSynthesis(poll: Poll, items: FeedItem[]): FeedItem | undefined {
  const title = SYNTHESES[canonicalInstitute(poll.institute)]?.title
  return title && earliest(items.filter((i) => title.test(plain(i.title)) && publishedAfter(i.date, poll)))
}

// ——— Ajout aux sondages ———

const isNotice = (s: PollSource) => s.kind === 'notice' || /commission-des-sondages\.fr/.test(s.url)

/** Synthèse (gardée, sinon trouvée dans le flux) et notice (trouvée ou conservée) d'un sondage. */
function linksOf(poll: Poll, own: PollSource[], kept: PollSource[], sources: LinkSources): PollSource[] {
  const known = [...own, ...kept].find((s) => s.kind === 'synthese')
  const item = known
    ? undefined
    : findSynthesis(poll, sources.publications[canonicalInstitute(poll.institute)] ?? [])
  const synthesis: PollSource | undefined =
    known ?? (item && { label: SYNTHESIS_LABEL, url: item.url, kind: 'synthese' })
  const hasNotice = own.some(isNotice)
  const entry = hasNotice ? undefined : findNotice(poll, sources.notices)
  const notices: PollSource[] = hasNotice
    ? []
    : entry
      ? [{ label: NOTICE_LABEL, url: entry.url, kind: 'notice' }]
      : kept.filter((s) => s.kind === 'notice')
  return [...(synthesis ? [synthesis] : []), ...notices]
}

/**
 * Ajoute à chaque sondage la synthèse de l'institut, en premier, et sa notice si la page n'en donne pas.
 * Le flux ne sert qu'à trouver une synthèse manquante : une synthèse déjà enregistrée (trouvée lors d'une
 * synchronisation précédente ou corrigée à la main) est gardée, même si le flux en propose une autre.
 * Une notice déjà trouvée est gardée quand elle n'est plus repérable (site injoignable).
 */
export function addLinks(polls: Poll[], previous: Poll[], sources: LinkSources): Poll[] {
  const before = new Map(previous.map((p) => [p.id, p.sources]))
  return polls.map((poll) => {
    const kept = before.get(poll.id) ?? []
    const own = poll.sources.map((s): PollSource => (isNotice(s) ? { ...s, kind: 'notice' } : s))
    const links = linksOf(poll, own, kept, sources)
    return {
      ...poll,
      sources: [...links, ...own.filter((s) => s.kind !== 'synthese' && !links.some((l) => l.url === s.url))],
    }
  })
}
