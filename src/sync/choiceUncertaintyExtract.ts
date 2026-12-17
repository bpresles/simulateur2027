// Extraction de l'incertitude du choix au 1er tour depuis le rapport PDF d'un institut. Module pur : il reçoit
// le texte du rapport page par page (extrait ailleurs) et rend la saisie ou la raison de l'échec. Au moindre
// doute (dates, question, total, nom inconnu, ligne ≠ 100), il n'écrit rien : l'alerte de saisie prend le relais.
import type { ChoiceUncertaintyEntry, Poll } from '../domain/shared/types'
import { canonicalInstitute } from '../domain/polls/identity'
import { isoDate, month } from '../infra/sources/frenchDates'

/** Nombre minimal de candidats lus pour accepter l'extraction. */
export const MIN_EXTRACTED_CANDIDATES = 5

export interface KnownCandidate {
  id: string
  name: string
}

export interface ExtractInput {
  poll: Pick<Poll, 'institute' | 'fieldwork'>
  /** Texte du rapport, une chaîne par page (la première page d'index 0). */
  pages: readonly string[]
  /** Lien du rapport PDF, repris dans la source de la saisie. */
  pdfUrl: string
  /** Candidats de `polls-2027.json`, simulés ou non. */
  candidates: readonly KnownCandidate[]
  /** Texte de la page de synthèse de l'institut, quand il en faut une pour lever une ambiguïté. */
  synthesisText?: string
}

export type ExtractResult = { ok: true; entry: ChoiceUncertaintyEntry } | { ok: false; reason: string }

export type Extractor = (input: ExtractInput) => ExtractResult

const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Minuscules, sans accents, apostrophes droites, espaces réduits. */
const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

const fold = (s: string) => plain(s).replace(/[^a-z0-9]/g, '')

const lines = (page: string) => page.split('\n').map((l) => l.replace(/\s+$/, ''))

/**
 * Dates de terrain lues après `prefix` (« du 14 au 16 décembre 2026 », « du 30 novembre au 2 décembre 2026 »).
 * Toutes les occurrences du rapport doivent donner le même terrain, qui doit égaler celui du sondage.
 */
function checkFieldwork(
  pages: readonly string[],
  prefix: string,
  fieldwork: { start: string; end: string },
): string | undefined {
  const text = plain(pages.join('\n'))
  const re = new RegExp(
    `${prefix} du (\\d{1,2})(?:er)?(?: ([a-z.]+))?(?: (\\d{4}))? au (\\d{1,2})(?:er)? ([a-z.]+) (\\d{4})`,
    'g',
  )
  const found = new Set<string>()
  for (const m of text.matchAll(re)) {
    const endMonth = month(m[5]!)
    const startMonth = m[2] ? month(m[2]) : endMonth
    if (endMonth < 0 || startMonth < 0) return `mois illisible dans les dates de terrain (« ${m[0]} »)`
    const endYear = Number(m[6])
    const startYear = m[3] ? Number(m[3]) : startMonth > endMonth ? endYear - 1 : endYear
    const start = isoDate(startYear, startMonth, Number(m[1]))
    const end = isoDate(endYear, endMonth, Number(m[4]))
    if (!start || !end) return `date de terrain invalide (« ${m[0]} »)`
    found.add(`${start}/${end}`)
  }
  if (found.size === 0) return 'dates de terrain introuvables dans le rapport'
  const expected = `${fieldwork.start}/${fieldwork.end}`
  if (found.size > 1 || !found.has(expected)) {
    return `dates de terrain du rapport (${[...found].join(' ; ')}) différentes de celles du sondage (${expected})`
  }
  return undefined
}

interface Row {
  name: string
  /** Part (%) qui est sûre de son choix. */
  sure: number
  /** Part (%) qui pourrait changer d'avis. */
  change: number
}

/**
 * Les lignes sont lues « sûr » puis « changer d'avis » : l'en-tête « sûr » doit précéder l'en-tête « changer
 * d'avis » sur une même ligne de la page, car sûr + changer = 100 ne détecte pas deux colonnes inversées.
 */
function checkColumnOrder(pageLines: readonly string[], sure: string, change: string): string | undefined {
  const header = pageLines.map(plain).find((l) => l.includes(sure) && l.includes(change))
  if (!header) return 'en-têtes de colonnes « sûr » / « changer d’avis » introuvables'
  return header.lastIndexOf(sure) < header.lastIndexOf(change)
    ? undefined
    : 'colonnes « sûr » et « changer d’avis » dans un ordre inattendu'
}

/** Associe chaque ligne à un candidat connu et vérifie sûr + changer = 100 ; un nom inconnu fait tout échouer. */
function toByCandidate(rows: readonly Row[], candidates: readonly KnownCandidate[]): Record<string, number> | string {
  const byName = new Map(candidates.map((c) => [fold(c.name), c.id]))
  const byCandidate: Record<string, number> = {}
  for (const r of rows) {
    if (r.sure + r.change !== 100) return `ligne « ${r.name} » : ${r.sure} + ${r.change} ≠ 100`
    const id = byName.get(fold(r.name))
    if (!id) return `candidat inconnu : « ${r.name} »`
    if (id in byCandidate) return `candidat en double : « ${r.name} »`
    byCandidate[id] = r.change
  }
  if (Object.keys(byCandidate).length < MIN_EXTRACTED_CANDIDATES) {
    return `moins de ${MIN_EXTRACTED_CANDIDATES} candidats lus (${Object.keys(byCandidate).length})`
  }
  return byCandidate
}

const done = (
  input: ExtractInput,
  overall: number,
  byCandidate: Record<string, number>,
  note: string,
  label: string,
): ExtractResult => ({
  ok: true,
  entry: {
    institute: input.poll.institute,
    fieldworkEnd: input.poll.fieldwork.end,
    overall,
    byCandidate,
    note: `${note} Extrait automatiquement du rapport.`,
    source: { label, url: input.pdfUrl },
  },
})

// ——— Ifop-Fiducial ———

const IFOP_QUESTION = 'etes sur(e) de votre choix ou que vous pouvez encore changer d\'avis'

/** Rapport Ifop : « Nom ..... sûr changer 100 » par candidat, « Ensemble des électeurs » en tête. */
export const extractIfop: Extractor = (input) => {
  const dates = checkFieldwork(input.pages, 'questionnaire auto-administre en ligne', input.poll.fieldwork)
  if (dates) return fail(dates)
  const index = input.pages.findIndex((p) => plain(p).includes(IFOP_QUESTION))
  if (index < 0) return fail('question sur la sûreté du choix absente du rapport')
  const pageLines = lines(input.pages[index]!)
  const columns = checkColumnOrder(pageLines, 'vous etes sur', 'vous pouvez encore')
  if (columns) return fail(columns)
  const rowRe = /^\s*(.+?)\s*\.{2,}\s*(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})\s*$/
  let totalAt = -1
  let total: { sure: number; change: number } | undefined
  const rows: Row[] = []
  for (const [i, line] of pageLines.entries()) {
    const m = line.match(rowRe)
    if (!m) continue
    const [sure, change, sum] = [Number(m[2]), Number(m[3]), Number(m[4])]
    if (sum !== 100) return fail(`ligne « ${m[1]} » : total ${sum} ≠ 100`)
    if (fold(m[1]!) === 'ensembledeselecteurs') {
      if (total) return fail('plusieurs lignes « Ensemble des électeurs »')
      total = { sure, change }
      totalAt = i
    } else rows.push({ name: m[1]!, sure, change })
  }
  if (!total || totalAt < 0) return fail('ligne « Ensemble des électeurs » absente')
  if (total.sure + total.change !== 100) return fail(`total : ${total.sure} + ${total.change} ≠ 100`)
  const byCandidate = toByCandidate(rows, input.candidates)
  if (typeof byCandidate === 'string') return fail(byCandidate)

  // Base : colonne de gauche des lignes entre « Base : » et la ligne du total (les en-têtes sont à droite).
  const start = pageLines.findIndex((l) => l.trim().startsWith('Base'))
  if (start < 0 || start > totalAt) return fail('base de la question absente')
  const base = pageLines
    .slice(start, totalAt)
    .map((l) => l.trim().split(/\s{2,}/)[0]!)
    .filter(Boolean)
    .join(' ')
    .replace(/\s+/g, ' ')
  const printed = pageLines.map((l) => l.trim().match(/^Ifop-Fiducial pour .*\s(\d{1,3})$/)?.[1]).find(Boolean)
  return done(input, total.change, byCandidate, `${base}.`, `Rapport Ifop-Fiducial (p. ${printed ?? index + 1})`)
}

// ——— Elabe ———

const ELABE_QUESTION = 'etes sur(e) de votre choix ou que vous pourriez changer d\'avis'
const ELABE_SYNTHESIS = /(\d{1,3})\s*%\s+des personnes ayant declare une intention de vote affirment qu'elles pourraient changer d'avis/

/**
 * Rapport Elabe : diapositive « 1er tour - configuration N », une ligne « NOM 75 25 » par candidat (sûr puis
 * pourrait changer). Le total est sur des lignes isolées autour du graphique, dans un ordre qui ne dit pas
 * lequel est « pourrait changer » : la phrase de la page de synthèse le tranche.
 */
export const extractElabe: Extractor = (input) => {
  const dates = checkFieldwork(input.pages, 'interrogation par internet', input.poll.fieldwork)
  if (dates) return fail(dates)
  const index = input.pages.findIndex((p) => plain(p).includes(ELABE_QUESTION))
  if (index < 0) return fail('question sur la sûreté du choix absente du rapport')
  const pageLines = lines(input.pages[index]!)
  const columns = checkColumnOrder(pageLines, 'je suis sur', 'je pourrais changer')
  if (columns) return fail(columns)
  const rows: Row[] = []
  const loose: number[] = []
  for (const line of pageLines) {
    const t = line.trim()
    if (/^\d{1,3}$/.test(t)) {
      loose.push(Number(t))
      continue
    }
    const m = t.match(/^(?:(\d{1,3})\s+)?(\p{L}.*?)\s+(\d{1,3})\s+(\d{1,3})$/u)
    if (!m) continue
    if (m[1]) loose.push(Number(m[1]))
    rows.push({ name: m[2]!, sure: Number(m[3]), change: Number(m[4]) })
  }
  const byCandidate = toByCandidate(rows, input.candidates)
  if (typeof byCandidate === 'string') return fail(byCandidate)

  const pairs = [...new Set(loose)].filter((v) => v < 50 && loose.includes(100 - v))
  if (pairs.length !== 1) return fail('total introuvable ou ambigu dans la diapositive')
  const low = pairs[0]!
  const sentence = plain(input.synthesisText ?? '').match(ELABE_SYNTHESIS)
  if (!sentence) return fail('total ambigu dans le rapport et phrase de la page de synthèse introuvable')
  const overall = Number(sentence[1])
  if (overall !== low && overall !== 100 - low) {
    return fail(`total de la synthèse (${overall}) absent de la diapositive (${low} / ${100 - low})`)
  }
  const configuration = plain(pageLines.join(' ')).match(/configuration (\d+)/)?.[1]
  const scope = pageLines.map((l) => l.trim()).find((l) => /^En % des intentions de vote/i.test(l))
  const base = `${scope ? scope.replace(/^En %/, 'Base : en %') : 'Base : intentions de vote'}${configuration ? `, configuration ${configuration}` : ''}.`
  return done(input, overall, byCandidate, base, `Rapport Elabe (slide ${index + 1})`)
}

/** Extracteur de chaque institut (nom canonique) dont le rapport publie l'incertitude du choix. */
export const EXTRACTORS: Record<string, Extractor> = {
  'Ifop-Fiducial': extractIfop,
  Elabe: extractElabe,
}

export const extractorFor = (institute: string): Extractor | undefined => EXTRACTORS[canonicalInstitute(institute)]

// ——— Recherche des rapports ———

const NAMED_ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', rsquo: '’', lsquo: '‘', laquo: '«', raquo: '»',
  hellip: '…', eacute: 'é', egrave: 'è', agrave: 'à', ecirc: 'ê', ccedil: 'ç',
}

/** Texte brut d'une page HTML : scripts et styles retirés, balises remplacées par une espace, entités décodées. */
export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec?: string, hex?: string, name?: string) =>
      dec || hex ? String.fromCodePoint(dec ? Number(dec) : parseInt(hex!, 16)) : (NAMED_ENTITIES[name!] ?? m),
    )
    .replace(/\s+/g, ' ')
    .trim()
}

/** Nombre maximal de PDF essayés par vague. */
export const MAX_REPORT_LINKS = 8

/**
 * Liens vers des rapports PDF d'une page HTML : fichiers `.pdf` et fichiers Elabe sans extension
 * (`elabe.fr/fichier-pdf/…`), hors notices de la Commission des sondages. Liens relatifs résolus par rapport à
 * `baseUrl` ; sans doublon, dans l'ordre de la page.
 */
export function findReportLinks(html: string, baseUrl: string): string[] {
  const urls: string[] = []
  for (const m of html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)) {
    let url: URL
    try {
      url = new URL(m[1]!.replace(/&amp;/g, '&'), baseUrl)
    } catch {
      continue
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') continue
    if (/(^|\.)commission-des-sondages\.fr$/.test(url.hostname)) continue
    if (!/\.pdf$/i.test(url.pathname) && !/\/fichier-pdf\//.test(url.pathname)) continue
    url.hash = ''
    if (!urls.includes(url.href)) urls.push(url.href)
  }
  return urls.slice(0, MAX_REPORT_LINKS)
}
