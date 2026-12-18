// Lecture de la page Wikipedia « Liste de sondages sur l'élection présidentielle française de 2027 »,
// à partir de son wikitext : sondages de 1er tour de la période la plus récente, duels de 2nd tour.
import { addDays } from '../../domain/shared/dates'
import type { Fieldwork, HistoricalPoll, Hypothesis, Poll, SecondRoundPoll } from '../../domain/shared/types'
import { CandidateResolver, knownInstitute, pollId, surname } from '../../domain/polls/identity'
import { NO_SPONSOR, ROLLING_BRIDGE_DAYS } from '../../domain/sync/pollPage'
import type { PollPageReader, WikipediaPolls } from '../../domain/sync/pollPage'
import { FEEDS } from '../../domain/sync/sourceCatalog'
import { isoDate, month } from './frenchDates'

/** Un total plus éloigné de 100 signale une ligne mal saisie ou décalée. */
const TOTAL_TOLERANCE = { firstRound: 3, secondRound: 1 }

interface Cell {
  attrs: string
  text: string
  header: boolean
}
type Row = Cell[]

interface Table {
  /** Titres des sections englobantes, par niveau (2 pour « == … == »). */
  headings: string[]
  rows: Row[]
}

interface Person {
  name: string
  keys: string[]
}

/** Une valeur de cellule ; `person` : candidat nommé dans la cellule (remplaçant ou colonne « Autres »). */
interface Entry {
  value: number
  person?: Person
}

interface PollRow {
  /** Cellules institut, dates et échantillon : identiques sur toutes les hypothèses d'un sondage. */
  head: string
  institute: string
  url?: string
  fieldwork: Fieldwork
  sampleSize: number
  /** Valeurs de chaque colonne, avec le candidat de la colonne (absent pour « Autres »). */
  columns: { candidate: Person | null; entries: Entry[] }[]
}

interface Period {
  label: string
  year?: number
  start?: string
  isOfficialList: boolean
  rows: PollRow[]
  skipped: string[]
}

// ——— Wikitext ———

/** Découpe au premier niveau : hors des liens [[…]], [url …] et des modèles {{…}}. */
function splitTopLevel(text: string, sep: string): string[] {
  const parts: string[] = []
  let depth = 0
  let start = 0
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (c === '[' || c === '{') depth++
    else if (c === ']' || c === '}') depth = Math.max(0, depth - 1)
    else if (depth === 0 && text.startsWith(sep, i)) {
      parts.push(text.slice(start, i))
      start = i + sep.length
      i += sep.length - 1
    }
  }
  parts.push(text.slice(start))
  return parts
}

/**
 * Une cellule « attributs | contenu » ou « contenu ». Les attributs peuvent être produits par un modèle :
 * « {{Infobox Parti politique français/couleurs|RN}} | '''{{blanc|32,5}}''' ».
 */
function cell(raw: string, header: boolean): Cell {
  const [first, ...rest] = splitTopLevel(raw, '|')
  const attributes = /=|^\s*$/.test(first!) || /^\s*(\{\{[^{}]*\}\}\s*)+$/.test(first!)
  return rest.length > 0 && attributes
    ? { attrs: first!, text: rest.join('|'), header }
    : { attrs: '', text: raw, header }
}

const span = (c: Cell, name: 'rowspan' | 'colspan') =>
  Math.max(1, Number(c.attrs.match(new RegExp(`${name}\\s*=\\s*["']?(\\d+)`, 'i'))?.[1] ?? 1))

/** Texte affiché : modèles de mise en forme dépliés, notes, balises et gras retirés. */
const clean = (s: string) =>
  s
    .replace(/<ref[^>]*\/>|<ref[^>]*>[\s\S]*?<\/ref>/gi, '')
    .replace(/\{\{\s*(?:blanc|nobr|nowrap|nombre|formatnum)\s*[|:]\s*([^{}|]*)[^{}]*\}\}/gi, '$1')
    .replace(/\{\{[^{}]*\}\}/g, '')
    // Balises seulement : « <1 » est une valeur.
    .replace(/<\/?[a-z][^>]*>/gi, ' ')
    .replace(/'''?|&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** État de la lecture ligne à ligne du wikitext : tableaux terminés, titres en cours et tableau ouvert. */
interface TableReader {
  tables: Table[]
  headings: string[]
  table?: Table
  row: Row
  depth: number
}

function closeTable(st: TableReader): void {
  if (--st.depth === 0 && st.table) {
    if (st.row.length) st.table.rows.push(st.row)
    st.tables.push(st.table)
    st.table = undefined
  }
}

/** Ligne à l'intérieur d'un tableau de premier niveau : nouvelle ligne `|-`, cellules d'en-tête `!` ou de données `|`. */
function addTableLine(st: TableReader, table: Table, line: string): void {
  if (line.startsWith('|-')) {
    if (st.row.length) table.rows.push(st.row)
    st.row = []
  } else if (line.startsWith('!')) {
    st.row.push(
      ...splitTopLevel(line.slice(1), '!!')
        .flatMap((p) => splitTopLevel(p, '||'))
        .map((p) => cell(p, true)),
    )
  } else if (line.startsWith('|')) {
    st.row.push(...splitTopLevel(line.slice(1), '||').map((p) => cell(p, false)))
  } else if (st.row.length) {
    st.row.at(-1)!.text += `\n${line}`
  }
}

function readLine(st: TableReader, line: string): void {
  const heading = st.depth === 0 ? line.match(/^(={2,6})\s*(.+?)\s*\1$/) : null
  if (heading) {
    const level = heading[1]!.length
    st.headings.length = level
    st.headings[level] = clean(heading[2]!)
  } else if (line.startsWith('{|')) {
    if (++st.depth === 1) [st.table, st.row] = [{ headings: [...st.headings], rows: [] }, []]
  } else if (line.startsWith('|}')) {
    closeTable(st)
  } else if (st.table && st.depth <= 1 && !line.startsWith('|+')) {
    addTableLine(st, st.table, line)
  }
}

/** Tous les tableaux de la page, avec les titres des sections qui les contiennent. */
function readTables(text: string): Table[] {
  const st: TableReader = { tables: [], headings: [], row: [], depth: 0 }
  for (const line of text.split('\n').map((l) => l.trim())) readLine(st, line)
  return st.tables
}

/** Développe les cellules fusionnées : chaque ligne reçoit une cellule par colonne (la même si fusionnée). */
function expand(rows: Row[]): Row[] {
  const pending: { cell: Cell; rows: number }[] = []
  return rows.map((row) => {
    const out: Row = []
    const queue = [...row]
    for (let col = 0; queue.length > 0 || (pending[col]?.rows ?? 0) > 0; col++) {
      const carried = pending[col]
      if (carried && carried.rows > 0) {
        carried.rows--
        out.push(carried.cell)
        continue
      }
      const c = queue.shift()!
      const [rows, cols] = [span(c, 'rowspan'), span(c, 'colspan')]
      for (let k = 0; k < cols; k++) {
        pending[col + k] = { cell: c, rows: rows - 1 }
        out.push(c)
      }
      col += cols - 1
    }
    return out
  })
}

// ——— Valeurs ———

const fold = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()

/**
 * Dates de terrain : « 14-16 octobre », « 24 septembre - 7 octobre », « 1er-3 octobre 2026 ».
 * Sans année, celle de la section (`year`) ; un mois de début postérieur au mois de fin tombe l'année
 * précédente.
 */
export function parseFieldwork(raw: string, year?: number): Fieldwork | undefined {
  const t = fold(clean(raw)).match(
    /^(?:(\d{1,2})(?:er)?\s*([a-z.]+)?\s*[-–]\s*)?(\d{1,2})(?:er)?\s+([a-z.]+)(?:\s+(\d{4}))?$/,
  )
  if (!t) return undefined
  const endYear = t[5] ? Number(t[5]) : year
  const endMonth = month(t[4]!)
  if (!endYear || endMonth < 0) return undefined
  const end = isoDate(endYear, endMonth, Number(t[3]))
  return end ? fieldworkRange(t, endYear, endMonth, end) : undefined
}

/** Terrain complet à partir de sa fin ; le début est lu dans `t` (« 14-16 », « 24 septembre - 7 »). */
function fieldworkRange(t: RegExpMatchArray, endYear: number, endMonth: number, end: string): Fieldwork | undefined {
  if (!t[1]) return { start: end, end }
  const startMonth = t[2] ? month(t[2]) : endMonth
  if (startMonth < 0) return undefined
  const start = isoDate(startMonth > endMonth ? endYear - 1 : endYear, startMonth, Number(t[1]))
  return start && start <= end ? { start, end } : undefined
}

/** Score en % (« 15,5 », « <1 ») ; null si le candidat n'est pas testé (« — »), undefined si illisible. */
export function parsePercent(raw: string): number | null | undefined {
  const t = clean(raw).replace(/%/g, '').replace(',', '.').trim()
  if (t === '' || /^[–—-]$/.test(t)) return null
  // « <1 » : moitié du seuil, faute de chiffre publié.
  const below = t.match(/^<\s*(\d+(?:\.\d+)?)$/)
  if (below) return Number(below[1]) / 2
  return /^\d+(?:\.\d+)?$/.test(t) ? Number(t) : undefined
}

/** Premier lien interne qui n'est pas une image : le candidat nommé. */
function person(text: string): Person | undefined {
  for (const m of text.matchAll(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g)) {
    const target = m[1]!.trim()
    if (/^(fichier|file|image):/i.test(target)) continue
    const name = target.replace(/\s*\([^)]*\)$/, '')
    return { name, keys: [name, clean(m[2] ?? name)] }
  }
  return undefined
}

/** Valeurs d'une cellule, séparées par <hr> : « 4<br><small>'''[[David Lisnard|Lisnard]]'''</small> ». */
function cellEntries(text: string): (Entry | null | undefined)[] {
  return text.split(/<hr\s*\/?>/i).map((segment) => {
    const value = parsePercent(segment.replace(/<small>[\s\S]*?<\/small>|\[\[[^\]]*\]\]/gi, ''))
    return value === null || value === undefined ? value : { value, person: person(segment) }
  })
}

/** Lien externe [url libellé] ou interne [[cible|libellé]] d'une cellule institut. */
function firm(raw: string): { label: string; url?: string } {
  const external = raw.match(/\[(https?:\/\/[^\s\]]+)\s+([^\]]+)\]/)
  if (external) return { label: clean(external[2]!), url: external[1] }
  const internal = raw.match(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/)
  return { label: clean(internal ? (internal[2] ?? internal[1]!) : raw) }
}

const SPONSOR_NAMES: Record<string, string> = {
  bfmtv: 'BFMTV',
  cnews: 'CNews',
  huffpost: 'HuffPost',
  jdd: 'JDD',
  lci: 'LCI',
  lcp: 'LCP',
  m6: 'M6',
  rtl: 'RTL',
  tf1: 'TF1',
}

const INSTITUTE_SLUG =
  /(?:^|-)(?:ifop(?:-fiducial)?|elabe|yougov|opinionway|odoxa|cluster-?17|(?:toluna-)?harris(?:-interactive)?|ipsos(?:-bva)?|bva|verian|csa|viavoice)(?=-|$)/

/**
 * Commanditaire lu dans le nom de la notice de la Commission des sondages, après le nom de l'institut :
 * « 10323-pres-iv-yougov-le-huffpost-18-octobre.pdf » → « Le HuffPost ».
 */
export function sponsorFromNotice(url: string | undefined): string {
  const slug = url?.match(
    /commission-des-sondages\.fr\/.*\/\d+-pres-([a-z0-9-]+?)-\d{1,2}(?:er)?-[a-z]+\.pdf$/i,
  )?.[1]
  const parts = slug?.toLowerCase().split(INSTITUTE_SLUG)
  const words = parts && parts.length > 1 ? parts.at(-1)!.split('-').filter(Boolean) : []
  if (words.length === 0) return NO_SPONSOR
  return words
    .map((w, i) => SPONSOR_NAMES[w] ?? (i === 0 || w.length > 3 ? w.charAt(0).toUpperCase() + w.slice(1) : w))
    .join(' ')
}

const frDate = (iso: string) => iso.split('-').reverse().join('/')

// ——— Tableaux ———

/** Colonnes de candidats d'un tableau de sondages ; null (et une alerte) si les colonnes de tête sont inattendues. */
function readPollHeaders(
  table: Table,
  skipped: string[],
): { grid: Row[]; width: number; candidates: (Person | null)[] } | null {
  const grid = expand(table.rows)
  const headers = grid.filter((r) => r.every((c) => c.header))
  const meta = (headers[0] ?? []).slice(0, 3).map((c) => fold(clean(c.text)))
  if (!/sondeur/.test(meta[0] ?? '') || !/date/.test(meta[1] ?? '') || !/echantillon/.test(meta[2] ?? '')) {
    skipped.push(`Tableau « ${table.headings.at(-1)} » ignoré : colonnes inattendues (${meta.join(', ')})`)
    return null
  }
  const width = Math.max(...headers.map((r) => r.length))
  const candidates = Array.from(
    { length: width },
    (_, i) => headers.map((r) => (r[i] ? person(r[i].text) : undefined)).find(Boolean) ?? null,
  )
  return { grid, width, candidates }
}

/** Valeurs d'une ligne par colonne ; une cellule fusionnée sur plusieurs colonnes (colonne PS double) ne compte qu'une fois. */
type RawColumn = { candidate: Person | null; entries: (Entry | null | undefined)[] }

function rowColumns(values: Cell[], candidates: (Person | null)[]): RawColumn[] {
  return values.flatMap((c, i) =>
    i > 0 && values[i - 1] === c
      ? []
      : [{ candidate: candidates[i + 3] ?? null, entries: cellEntries(c.text) }],
  )
}

/** Ligne de couleurs (aucune valeur chiffrée) ou d'événement (une cellule sur toute la largeur). */
const isDataRow = (row: Row, width: number): boolean =>
  row.slice(3).some((c) => /\d/.test(clean(c.text))) && !row.some((c) => span(c, 'colspan') >= width - 3)

/** Raison pour laquelle l'échantillon ou les scores d'une ligne sont inutilisables ; undefined si tout est lisible. */
function scoreProblem(sampleSize: number, columns: RawColumn[], tolerance: number): string | undefined {
  const entries = columns.flatMap((col) => col.entries)
  if (!sampleSize || entries.some((e) => e === undefined)) return `${sampleSize ? 'score' : 'échantillon'} illisible`
  const total = entries.reduce((s, e) => s + (e?.value ?? 0), 0)
  return Math.abs(total - 100) > tolerance ? `total de ${Math.round(total * 10) / 10} %` : undefined
}

/** Ligne de sondage lue, ou null après avoir consigné dans `skipped` la raison de son rejet. */
function readPollRow(
  row: Row,
  year: number | undefined,
  tolerance: number,
  skipped: string[],
  head: { width: number; candidates: (Person | null)[] },
): PollRow | null {
  const { width, candidates } = head
  const { label, url } = firm(row[0]?.text ?? '')
  const fieldwork = row[1] && parseFieldwork(row[1].text, year)
  const skip = (problem: string): null => {
    skipped.push(`${label || '?'}${fieldwork ? ` (${frDate(fieldwork.end)})` : ''} : ${problem}`)
    return null
  }
  if (row.length !== width) return skip(`${row.length} cellules pour ${width} colonnes`)
  if (!fieldwork) return skip(`dates illisibles (« ${clean(row[1]!.text)} »)`)
  const institute = knownInstitute(label)
  if (!institute) return skip('institut inconnu')
  const sampleSize = Number(clean(row[2]!.text).replace(/\D/g, ''))
  const columns = rowColumns(row.slice(3), candidates)
  const problem = scoreProblem(sampleSize, columns, tolerance)
  if (problem) return skip(problem)
  return {
    head: row
      .slice(0, 3)
      .map((c) => c.text)
      .join('|'),
    institute,
    url,
    fieldwork,
    sampleSize,
    columns: columns.map((col) => ({
      candidate: col.candidate,
      entries: col.entries.filter((e): e is Entry => !!e),
    })),
  }
}

/** Lignes de sondages d'un tableau « sondeur | dates | échantillon | un candidat par colonne | autres ». */
function readPollRows(
  table: Table,
  year: number | undefined,
  tolerance: number,
  skipped: string[],
): PollRow[] {
  const head = readPollHeaders(table, skipped)
  if (!head) return []
  const result: PollRow[] = []
  for (const row of head.grid.filter((r) => !r.every((c) => c.header))) {
    if (!isDataRow(row, head.width)) continue
    const pollRow = readPollRow(row, year, tolerance, skipped, head)
    if (pollRow) result.push(pollRow)
  }
  return result
}

/** Année et premier jour d'une période : « Octobre-décembre 2026 », « Premier semestre 2026 », « Année 2025 ». */
function periodStart(label: string): { year?: number; start?: string } {
  const year = Number(label.match(/\b(\d{4})\b/)?.[1]) || undefined
  if (!year) return {}
  const folded = fold(label)
  const first = folded
    .match(/[a-z]+/g)
    ?.map(month)
    .find((m) => m >= 0)
  return { year, start: isoDate(year, first ?? (/second semestre/.test(folded) ? 6 : 0), 1) }
}

const OFFICIAL_LIST_HEADING = /liste officielle|campagne officielle|candidats officiels|depuis l.officialisation/
const EXCLUDED_FIRST_ROUND_HEADING = /^autres\b|vote blanc/

type IdOf = (p: Person) => string

/** Période d'un tableau de 1er tour (section « Année AAAA » ou liste officielle), ou undefined s'il est hors périmètre. */
function periodHeading(table: Table): { label: string; isOfficialList: boolean } | undefined {
  if (!/premier tour/i.test(table.headings[2] ?? '')) return undefined
  const h3 = fold(table.headings[3] ?? '')
  if (EXCLUDED_FIRST_ROUND_HEADING.test(h3)) return undefined
  const isYearSection = /^annee \d{4}$/.test(h3)
  const isOfficialList =
    OFFICIAL_LIST_HEADING.test(h3) || table.headings.slice(3).some((h) => OFFICIAL_LIST_HEADING.test(fold(h ?? '')))
  return isYearSection || isOfficialList ? { label: table.headings.at(-1)!, isOfficialList } : undefined
}

/** Période nouvellement ouverte pour le tableau (année et premier jour lus dans son titre le plus précis). */
function newPeriod(table: Table, label: string, isOfficialList: boolean): Period {
  const yearHeading =
    [...table.headings].reverse().find((h) => h && /\b\d{4}\b/.test(h)) ?? (isOfficialList ? '2027' : '')
  const parsedStart = periodStart(yearHeading)
  return {
    label,
    year: parsedStart.year ?? (isOfficialList ? 2027 : undefined),
    start: parsedStart.start,
    isOfficialList,
    rows: [],
    skipped: [],
  }
}

/** 1er tour : sections « Année AAAA » et sections de campagne/liste officielle (hors section « Autres » / vote blanc). */
function readPeriods(tables: Table[]): Map<string, Period> {
  const periods = new Map<string, Period>()
  for (const table of tables) {
    const heading = periodHeading(table)
    if (!heading) continue
    const period = periods.get(heading.label) ?? newPeriod(table, heading.label, heading.isOfficialList)
    period.rows.push(...readPollRows(table, period.year, TOTAL_TOLERANCE.firstRound, period.skipped))
    periods.set(heading.label, period)
  }
  return periods
}

const latestEnd = (p: Period) => p.rows.reduce((m, r) => (r.fieldwork.end > m ? r.fieldwork.end : m), '')

/** La période la plus récente est celle dont un sondage se termine le plus tard, quel que soit son titre. */
function currentPeriodOf(periods: Map<string, Period>): Period | undefined {
  return [...periods.values()]
    .filter((p) => p.rows.length > 0)
    .reduce<Period | undefined>((best, p) => (!best || latestEnd(p) > latestEnd(best) ? p : best), undefined)
}

interface ActiveRow {
  periodLabel: string
  row: PollRow
}

/**
 * Lignes de la période courante, plus celles des autres périodes dans la fenêtre glissante (ex. fin décembre 2026 →
 * premier sondage de janvier 2027) : évite de retomber à 1 seul institut lors d'un changement de section, sauf dès que
 * ≥ 3 instituts publient sur la liste officielle des candidats.
 */
function activeRowsOf(
  periods: Map<string, Period>,
  current: Period,
  rollingWindowDays: number,
  officialList: boolean,
): { activeRows: ActiveRow[]; bridgedDates: string[] } {
  const maxEnd = latestEnd(current)
  const bridgePrevious = rollingWindowDays > 0 && !officialList
  const bridgeCutoff = addDays(maxEnd, -rollingWindowDays)
  const activeRows: ActiveRow[] = current.rows.map((row) => ({ periodLabel: current.label, row }))
  const bridgedDates: string[] = []
  if (bridgePrevious) {
    for (const p of periods.values()) {
      if (p.label === current.label) continue
      for (const row of p.rows) {
        if (row.fieldwork.end >= bridgeCutoff && row.fieldwork.end <= maxEnd) {
          activeRows.push({ periodLabel: p.label, row })
          bridgedDates.push(row.fieldwork.end)
        }
      }
    }
  }
  return { activeRows, bridgedDates }
}

/** Cumule les valeurs d'une colonne dans `scores`/`replacing` ; renvoie true si un candidat apparaît deux fois. */
function readColumn(
  column: PollRow['columns'][number],
  idOf: IdOf,
  names: Map<string, string>,
  scores: Record<string, number>,
  replacing: Record<string, string>,
): boolean {
  const { candidate, entries } = column
  const columnId = candidate ? idOf(candidate) : undefined
  let duplicate = false
  for (const { value, person: named } of entries) {
    const p = named ?? candidate
    // Valeur non nommée de la colonne « Autres » : comptée dans le total seulement.
    if (!p) continue
    const id = idOf(p)
    if (id in scores) duplicate = true
    scores[id] = value
    names.set(id, clean(p.keys[1] ?? p.name))
    if (columnId && id !== columnId) replacing[id] = columnId
  }
  return duplicate
}

/** Scores d'une hypothèse (ligne) et candidats remplacés ; `duplicate` signale un candidat présent deux fois. */
function readScores(
  row: PollRow,
  idOf: IdOf,
  names: Map<string, string>,
): { scores: Record<string, number>; replacing: Record<string, string>; duplicate: boolean } {
  const scores: Record<string, number> = {}
  const replacing: Record<string, string> = {}
  let duplicate = false
  for (const column of row.columns) {
    if (readColumn(column, idOf, names, scores, replacing)) duplicate = true
  }
  return { scores, replacing, duplicate }
}

/** Sources d'un sondage : notice ou publication de l'institut, puis la page Wikipedia. */
function pollSources(url: string | undefined): Poll['sources'] {
  return [
    ...(url
      ? [
          {
            label: /commission-des-sondages/.test(url) ? 'Notice (Commission des sondages)' : 'Publication',
            url,
          },
        ]
      : []),
    { label: 'Wikipedia – liste des sondages', url: FEEDS.wikipedia.page },
  ]
}

/** Sondages de 1er tour de la période (une hypothèse par ligne, regroupées par en-tête institut/dates/échantillon). */
function buildPolls(
  activeRows: ActiveRow[],
  idOf: IdOf,
  names: Map<string, string>,
  skipped: string[],
): Poll[] {
  const byHead = new Map<string, Poll>()
  for (const { periodLabel, row } of activeRows) {
    const { scores, replacing, duplicate } = readScores(row, idOf, names)
    if (duplicate) {
      skipped.push(`${row.institute} (${frDate(row.fieldwork.end)}) : candidat en double`)
      continue
    }
    // Un candidat nommé dans la colonne d'un autre le remplace, sauf si celui-ci est aussi testé.
    const replaced = Object.entries(replacing).filter(([, col]) => !(col in scores))
    const headKey = `${periodLabel}|${row.head}`
    const poll = byHead.get(headKey) ?? {
      id: pollId(row.institute, row.fieldwork.end),
      origin: 'wikipedia' as const,
      institute: row.institute,
      sponsor: sponsorFromNotice(row.url),
      fieldwork: row.fieldwork,
      sampleSize: row.sampleSize,
      sources: pollSources(row.url),
      note: 'Repris de Wikipedia : chiffres non revérifiés.',
      hypotheses: [],
    }
    poll.hypotheses.push({
      id: `H${poll.hypotheses.length + 1}`,
      scores,
      ...(replaced.length ? { replacing: Object.fromEntries(replaced) } : {}),
    })
    byHead.set(headKey, poll)
  }
  return [...byHead.values()].map((p) => ({ ...p, hypotheses: labelHypotheses(p.hypotheses, names) }))
}

interface HistoryCandidate {
  institute: string
  fieldwork: Fieldwork
  sampleSize: number
  scores: Record<string, number>
  quality: number
}

/** Scores simulés d'une ligne et masse hors offre ; null si un candidat apparaît deux fois. */
function historyScores(
  row: PollRow,
  idOf: IdOf,
  simulated: ReadonlySet<string>,
): { scores: Record<string, number>; offTargetMass: number } | null {
  const scores: Record<string, number> = {}
  let offTargetMass = 0
  let duplicate = false
  for (const { candidate, entries } of row.columns) {
    for (const { value, person: named } of entries) {
      const p = named ?? candidate
      if (!p) continue
      const id = idOf(p)
      if (id in scores) duplicate = true
      if (simulated.has(id)) scores[id] = value
      else offTargetMass += value
    }
  }
  return duplicate ? null : { scores, offTargetMass }
}

/** Vague retenue pour l'historique, ou null si elle est hors offre (RN actif et Mélenchon exigés, ≥ 75 % des voix). */
function historyCandidateOf(
  row: PollRow,
  idOf: IdOf,
  simulated: ReadonlySet<string>,
  activeRnIds: string[],
  coreHistoryIds: string[],
): { scores: Record<string, number>; total: number; quality: number } | null {
  const read = historyScores(row, idOf, simulated)
  if (!read) return null
  const { scores, offTargetMass } = read
  // Exiger la présence du candidat RN actif et du principal pôle de gauche (évite les vagues hors offre)
  if (!activeRnIds.some((id) => id in scores) || !('melenchon' in scores)) return null
  const total = Object.values(scores).reduce((s, v) => s + v, 0)
  if (total < 75) return null
  const corePresent = coreHistoryIds.filter((id) => id in scores).length
  return { scores, total, quality: corePresent * 25 + Object.keys(scores).length * 2 - offTargetMass * 2 }
}

/** Garde, pour une vague (institut + date de fin), l'hypothèse de meilleure qualité, normalisée à 100. */
function keepBestWave(
  historyBest: Map<string, HistoryCandidate>,
  row: PollRow,
  found: { scores: Record<string, number>; total: number; quality: number },
): void {
  const key = `${row.institute}|${row.fieldwork.end}`
  const prev = historyBest.get(key)
  if (prev && found.quality <= prev.quality) return
  const norm = Object.fromEntries(
    Object.entries(found.scores).map(([id, v]) => [id, Math.round(((v * 100) / found.total) * 10) / 10]),
  )
  historyBest.set(key, {
    institute: row.institute,
    fieldwork: row.fieldwork,
    sampleSize: Math.max(prev?.sampleSize ?? 0, row.sampleSize),
    scores: norm,
    quality: found.quality,
  })
}

/**
 * Historique des vagues de 1er tour (à partir de 2025) : UNE SEULE hypothèse par vague (institut + date de fin),
 * celle qui est la plus proche de l'offre simulée (exige le candidat RN actif `rnIds` et Mélenchon, exclut les
 * remplacements majeurs non actifs et rejette les lignes où moins de 75 % des voix appartiennent à l'offre simulée).
 */
function buildHistory(
  periods: Map<string, Period>,
  idOf: IdOf,
  simulated: ReadonlySet<string>,
  rnIds: ReadonlySet<string>,
): HistoricalPoll[] {
  const activeRnIds = rnIds.size > 0 ? [...rnIds] : ['lepen']
  const coreHistoryIds = [...new Set([...activeRnIds, 'melenchon', 'philippe', 'glucksmann', 'retailleau'])]
  const historyBest = new Map<string, HistoryCandidate>()
  for (const period of periods.values()) {
    if ((period.year ?? 0) < 2025) continue
    for (const row of period.rows) {
      if (row.fieldwork.end < '2025-01-01') continue
      const found = historyCandidateOf(row, idOf, simulated, activeRnIds, coreHistoryIds)
      if (found) keepBestWave(historyBest, row, found)
    }
  }
  return [...historyBest.values()]
    .map((b) => ({
      id: pollId(b.institute, b.fieldwork.end),
      institute: b.institute,
      fieldwork: b.fieldwork,
      sampleSize: b.sampleSize,
      scores: b.scores,
    }))
    .sort((a, b) => b.fieldwork.end.localeCompare(a.fieldwork.end) || a.institute.localeCompare(b.institute))
}

/** Duel de 2nd tour d'une ligne ; null hors duel entre deux candidats simulés distincts. */
function secondRoundPollOf(row: PollRow, idOf: IdOf, simulated: ReadonlySet<string>): SecondRoundPoll | null {
  const entries = row.columns.flatMap((col) =>
    col.entries.map((e) => ({ value: e.value, person: e.person ?? col.candidate })),
  )
  const ids = entries.map((e) => (e.person ? idOf(e.person) : ''))
  // Comme au 1er tour, seuls les duels entre candidats simulés servent de repères.
  if (ids.length !== 2 || ids[0] === ids[1] || !ids.every((id) => simulated.has(id))) return null
  return {
    origin: 'wikipedia',
    institute: row.institute,
    sponsor: sponsorFromNotice(row.url),
    fieldwork: row.fieldwork,
    sampleSize: row.sampleSize,
    url: row.url ?? FEEDS.wikipedia.page,
    scores: Object.fromEntries(ids.map((id, i) => [id, entries[i]!.value])),
  }
}

/** 2nd tour : un duel par ligne, à partir du début de la période (étendu au pont glissant si actif). */
function buildSecondRound(
  tables: Table[],
  current: Period,
  start: string,
  idOf: IdOf,
  simulated: ReadonlySet<string>,
): SecondRoundPoll[] {
  const secondRound: SecondRoundPoll[] = []
  for (const table of tables.filter((t) => /second tour/i.test(t.headings[2] ?? ''))) {
    for (const row of readPollRows(table, current.year, TOTAL_TOLERANCE.secondRound, [])) {
      if (row.fieldwork.end < start) continue
      const poll = secondRoundPollOf(row, idOf, simulated)
      if (poll) secondRound.push(poll)
    }
  }
  return secondRound
}

export function fromWikipedia(
  text: string,
  resolver: CandidateResolver,
  simulated: ReadonlySet<string>,
  rollingWindowDays = ROLLING_BRIDGE_DAYS,
  rnIds: ReadonlySet<string> = new Set(['lepen']),
): WikipediaPolls | undefined {
  const tables = readTables(text)
  const idOf: IdOf = (p) => resolver.resolve(p.keys, p.name, surname(p.name))
  const names = new Map<string, string>()

  const periods = readPeriods(tables)
  const current = currentPeriodOf(periods)
  if (!current) return undefined

  const officialInstitutes = new Set(current.rows.map((r) => r.institute)).size
  const officialList = current.isOfficialList && officialInstitutes >= 3
  const { activeRows, bridgedDates } = activeRowsOf(periods, current, rollingWindowDays, officialList)

  const skipped = [...current.skipped]
  const polls = buildPolls(activeRows, idOf, names, skipped)
  const history = buildHistory(periods, idOf, simulated, rnIds)

  const start = [current.start, ...current.rows.map((r) => r.fieldwork.end), ...bridgedDates]
    .filter((d): d is string => !!d)
    .sort()[0]!
  const secondRound = buildSecondRound(tables, current, start, idOf, simulated)
  return { period: { label: current.label, start }, officialList, polls, history, secondRound, skipped }
}

/** Candidats propres à chaque hypothèse (ceux qui ne sont pas testés partout), comme libellé. */
function labelHypotheses(hypotheses: Hypothesis[], names: Map<string, string>): Hypothesis[] {
  if (hypotheses.length < 2) return hypotheses
  const everywhere = Object.keys(hypotheses[0]!.scores).filter((id) =>
    hypotheses.every((h) => id in h.scores),
  )
  return hypotheses.map(({ id, scores, replacing }) => {
    const own = Object.keys(scores).filter((c) => !everywhere.includes(c))
    const label = own.length ? own.map((c) => names.get(c) ?? c).join(', ') : undefined
    return { id, label, scores, ...(replacing ? { replacing } : {}) }
  })
}

/** Lecteur de page de sondages fermé sur le wikitext récupéré : même lecture que `fromWikipedia`. */
export const wikipediaPageReader =
  (wikitext: string): PollPageReader =>
  (resolver, simulated, rollingWindowDays, rnIds) =>
    fromWikipedia(wikitext, resolver, simulated, rollingWindowDays, rnIds)
