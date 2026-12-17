import { MAX_REPORT_LINKS, waveLabel } from '../../domain/choiceUncertainty/extraction'
import type { ExtractionOutcome, KnownCandidate } from '../../domain/choiceUncertainty/extraction'
import { canonicalInstitute } from '../../domain/polls/identity'
import type { ChoiceUncertaintyEntry, Poll } from '../../domain/shared/types'
import { FEEDS, INDEX_PAGES } from '../../domain/sync/sourceCatalog'
import type { PdfTextReader, ReportFetcher, ReportReader } from './ports'

const MAX_PDF_BYTES = 40 * 1024 * 1024
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e))

export interface ExtractChoiceUncertaintyOptions {
  reports: ReportFetcher
  pdf: PdfTextReader
  reader: ReportReader
}

/**
 * Essaie d'extraire la saisie de chaque vague donnée : PDF candidats trouvés dans la synthèse, les sources du
 * sondage et la page d'index de l'institut, téléchargés puis lus ; le premier dont l'extraction réussit est gardé.
 * Ne lève jamais : tout échec devient un avertissement.
 */
export class ExtractChoiceUncertainty {
  constructor(private readonly options: ExtractChoiceUncertaintyOptions) {}

  async execute({
    waves,
    candidates,
  }: {
    waves: Poll[]
    candidates: readonly KnownCandidate[]
  }): Promise<ExtractionOutcome> {
    const { reports, pdf, reader } = this.options
    const outcome: ExtractionOutcome = { entries: [], warnings: [] }
    if (!waves.length) return outcome
    const warn = (p: Poll, reason: string) =>
      outcome.warnings.push({ institute: canonicalInstitute(p.institute), label: waveLabel(p), reason })
    if (!(await pdf.isAvailable())) {
      for (const p of waves) warn(p, 'Ghostscript (gs) introuvable')
      return outcome
    }
    for (const p of waves) {
      try {
        const extract = reader.extractorFor(p.institute)!
        const pages = [
          ...p.sources
            .filter((s) => s.url !== FEEDS.wikipedia.page)
            .map((s) => ({ url: s.url, synthesis: s.kind === 'synthese' })),
          ...(INDEX_PAGES[canonicalInstitute(p.institute)] ?? []).map((url) => ({ url, synthesis: false })),
        ].filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i && !/\.pdf(\?|$)/i.test(s.url))
        const links: string[] = []
        let synthesisText: string | undefined
        const failures: string[] = []
        for (const page of pages) {
          try {
            const html = await reports.html(page.url)
            if (page.synthesis) synthesisText = reader.htmlToText(html)
            for (const l of reader.findReportLinks(html, page.url)) if (!links.includes(l)) links.push(l)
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
            const bytes = await reports.pdf(url)
            if (bytes.length > MAX_PDF_BYTES) throw new Error('PDF trop volumineux')
            if (String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') throw new Error('ce n’est pas un PDF')
            const result = extract({ poll: p, pages: await pdf.pages(bytes), pdfUrl: url, candidates, synthesisText })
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
}
