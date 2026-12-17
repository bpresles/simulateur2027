// Extraction automatique de l'incertitude du choix depuis les rapports PDF des instituts (Ghostscript pour le
// texte), appelée par la synchronisation des sondages. Ne lève jamais : tout échec devient un avertissement.
import { execFile } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { ChoiceUncertaintyEntry, Poll } from '../src/domain/shared/types'
import { MAX_REPORT_LINKS } from '../src/domain/choiceUncertainty/extraction'
import type { KnownCandidate } from '../src/domain/choiceUncertainty/extraction'
import { extractorFor, findReportLinks, htmlToText } from '../src/infra/sources/reports'
import { canonicalInstitute } from '../src/domain/polls/identity'
import { FEEDS } from '../src/domain/sync/sourceCatalog'

/** Pages d'index des rapports d'un institut (nom canonique), en plus des sources du sondage. */
const INDEX_PAGES: Record<string, string[]> = {
  'Ifop-Fiducial': ['https://www.ifopgroup.com/article/lintention-de-vote-a-lelection-presidentielle-2027/'],
}

const run = promisify(execFile)
const MAX_PDF_BYTES = 40 * 1024 * 1024
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

export interface ExtractionOutcome {
  /** Saisies extraites, à ajouter au fichier. */
  entries: ChoiceUncertaintyEntry[]
  /** Avertissements : une ligne par vague dont l'extraction a échoué, avec la raison. */
  warnings: { institute: string; label: string; reason: string }[]
}

type Fetcher = (url: string, kind: 'html' | 'pdf') => Promise<Response>

const hasGhostscript = async (): Promise<boolean> => {
  try {
    await run('gs', ['--version'], { timeout: 10_000 })
    return true
  } catch {
    return false
  }
}

/** Texte de chaque page d'un PDF, par Ghostscript (une sortie par page). */
async function pdfPages(pdf: Uint8Array): Promise<string[]> {
  const dir = await mkdtemp(join(tmpdir(), 'sync-polls-pdf-'))
  try {
    await writeFile(join(dir, 'in.pdf'), pdf)
    try {
      await run(
        'gs',
        ['-q', '-dNOPAUSE', '-dBATCH', '-dSAFER', '-sDEVICE=txtwrite', `-sOutputFile=${join(dir, 'page-%d.txt')}`, join(dir, 'in.pdf')],
        { timeout: 90_000 },
      )
    } catch {
      throw new Error('Ghostscript a échoué sur le PDF')
    }
    const files = (await readdir(dir))
      .map((f) => f.match(/^page-(\d+)\.txt$/))
      .filter((m): m is RegExpMatchArray => Boolean(m))
      .map((m) => ({ n: Number(m[1]), name: m[0] }))
      .sort((a, b) => a.n - b.n)
    if (!files.length) throw new Error('aucune page de texte extraite du PDF')
    return await Promise.all(files.map((f) => readFile(join(dir, f.name), 'utf8')))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

const range = (p: Pick<Poll, 'fieldwork'>) => {
  const [s, e] = [p.fieldwork.start, p.fieldwork.end]
  const d = (iso: string) => iso.slice(8, 10)
  const m = (iso: string) => iso.slice(5, 7)
  return m(s) === m(e) ? `${d(s)}-${d(e)}/${m(e)}` : `${d(s)}/${m(s)}-${d(e)}/${m(e)}`
}

/** Libellé court d'une vague : « Ifop-Fiducial (14-16/12) ». */
export const waveLabel = (p: Pick<Poll, 'institute' | 'fieldwork'>) => `${p.institute} (${range(p)})`

/**
 * Essaie d'extraire la saisie de chaque vague donnée : PDF candidats trouvés dans la synthèse, les sources du
 * sondage et la page d'index de l'institut, téléchargés puis lus ; le premier dont l'extraction réussit est gardé.
 */
export async function extractChoiceUncertainty(
  waves: Poll[],
  candidates: readonly KnownCandidate[],
  fetchUrl: Fetcher,
): Promise<ExtractionOutcome> {
  const outcome: ExtractionOutcome = { entries: [], warnings: [] }
  if (!waves.length) return outcome
  const warn = (p: Poll, reason: string) =>
    outcome.warnings.push({ institute: canonicalInstitute(p.institute), label: waveLabel(p), reason })
  if (!(await hasGhostscript())) {
    for (const p of waves) warn(p, 'Ghostscript (gs) introuvable')
    return outcome
  }
  for (const p of waves) {
    try {
      const extract = extractorFor(p.institute)!
      const pages = [
        ...p.sources.filter((s) => s.url !== FEEDS.wikipedia.page).map((s) => ({ url: s.url, synthesis: s.kind === 'synthese' })),
        ...(INDEX_PAGES[canonicalInstitute(p.institute)] ?? []).map((url) => ({ url, synthesis: false })),
      ].filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i && !/\.pdf(\?|$)/i.test(s.url))
      const links: string[] = []
      let synthesisText: string | undefined
      const failures: string[] = []
      for (const page of pages) {
        try {
          const html = await (await fetchUrl(page.url, 'html')).text()
          if (page.synthesis) synthesisText = htmlToText(html)
          for (const l of findReportLinks(html, page.url)) if (!links.includes(l)) links.push(l)
        } catch (e) {
          failures.push(`${page.url} : ${reasonOf(e)}`)
        }
      }
      if (!links.length) {
        warn(p, `aucun rapport PDF trouvé${failures.length ? ` (${failures.join(' ; ')})` : ''}`)
        continue
      }
      let found: ChoiceUncertaintyEntry | undefined
      for (const url of links.slice(0, MAX_REPORT_LINKS)) {
        try {
          const res = await fetchUrl(url, 'pdf')
          const bytes = new Uint8Array(await res.arrayBuffer())
          if (bytes.length > MAX_PDF_BYTES) throw new Error('PDF trop volumineux')
          if (String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') throw new Error('ce n’est pas un PDF')
          const result = extract({ poll: p, pages: await pdfPages(bytes), pdfUrl: url, candidates, synthesisText })
          if (result.ok) {
            found = result.entry
            break
          }
          failures.push(`${url} : ${result.reason}`)
        } catch (e) {
          failures.push(`${url} : ${reasonOf(e)}`)
        }
      }
      if (found) outcome.entries.push(found)
      else warn(p, failures.join(' ; '))
    } catch (e) {
      warn(p, reasonOf(e))
    }
  }
  return outcome
}
