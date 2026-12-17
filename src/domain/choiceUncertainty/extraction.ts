// Extraction de l'incertitude du choix au 1er tour depuis le rapport PDF d'un institut : types, contrôles communs
// et règles de lecture. Aucune lecture de format ici : le texte du rapport arrive page par page. Au moindre doute
// (dates, question, total, nom inconnu, ligne ≠ 100), l'extraction n'écrit rien : l'alerte de saisie prend le relais.
import type { ChoiceUncertaintyEntry, Poll } from '../shared/types'
import { canonicalInstitute } from '../polls/identity'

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

export const fail = (reason: string): { ok: false; reason: string } => ({ ok: false, reason })

/** Minuscules, sans accents, apostrophes droites, espaces réduits. */
export const plain = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/\s+/g, ' ')
    .trim()

export const fold = (s: string) => plain(s).replace(/[^a-z0-9]/g, '')

export interface Row {
  name: string
  /** Part (%) qui est sûre de son choix. */
  sure: number
  /** Part (%) qui pourrait changer d'avis. */
  change: number
}

/** Associe chaque ligne à un candidat connu et vérifie sûr + changer = 100 ; un nom inconnu fait tout échouer. */
export function toByCandidate(rows: readonly Row[], candidates: readonly KnownCandidate[]): Record<string, number> | string {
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

export const done = (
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

/** Instituts dont le rapport publie l'incertitude du choix et dont la lecture est automatisée (noms canoniques). */
export const EXTRACTED_INSTITUTES = ['Ifop-Fiducial', 'Elabe'] as const
export type ExtractedInstitute = (typeof EXTRACTED_INSTITUTES)[number]

/** Vrai si un extracteur existe pour l'institut (nom canonique ou appellation à harmoniser). */
export const hasReportExtractor = (institute: string): boolean =>
  (EXTRACTED_INSTITUTES as readonly string[]).includes(canonicalInstitute(institute))

/** Nombre maximal de PDF essayés par vague. */
export const MAX_REPORT_LINKS = 8

export interface ExtractionOutcome {
  /** Saisies extraites, à ajouter au fichier. */
  entries: ChoiceUncertaintyEntry[]
  /** Avertissements : une ligne par vague dont l'extraction a échoué, avec la raison. */
  warnings: { institute: string; label: string; reason: string }[]
}

const range = (p: Pick<Poll, 'fieldwork'>) => {
  const [s, e] = [p.fieldwork.start, p.fieldwork.end]
  const d = (iso: string) => iso.slice(8, 10)
  const m = (iso: string) => iso.slice(5, 7)
  return m(s) === m(e) ? `${d(s)}-${d(e)}/${m(e)}` : `${d(s)}/${m(s)}-${d(e)}/${m(e)}`
}

/** Libellé court d'une vague : « Ifop-Fiducial (14-16/12) ». */
export const waveLabel = (p: Pick<Poll, 'institute' | 'fieldwork'>) => `${p.institute} (${range(p)})`
