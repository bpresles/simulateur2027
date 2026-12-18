import { MAX_REPORT_LINKS, waveLabel } from '../../domain/choiceUncertainty/extraction'
import type { ExtractionOutcome, Extractor, KnownCandidate } from '../../domain/choiceUncertainty/extraction'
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

type WaveResult = { entry: ChoiceUncertaintyEntry } | { reason: string }

/** Pages HTML à parcourir pour trouver les rapports d'une vague : sources et page d'index de l'institut, sans PDF ni doublon. */
function pagesOf(p: Poll): { url: string; synthesis: boolean }[] {
  return [
    ...p.sources
      .filter((s) => s.url !== FEEDS.wikipedia.page)
      .map((s) => ({ url: s.url, synthesis: s.kind === 'synthese' })),
    ...(INDEX_PAGES[canonicalInstitute(p.institute)] ?? []).map((url) => ({ url, synthesis: false })),
  ].filter((s, i, all) => all.findIndex((x) => x.url === s.url) === i && !/\.pdf(\?|$)/i.test(s.url))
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
    const { pdf } = this.options
    const outcome: ExtractionOutcome = { entries: [], warnings: [] }
    if (!waves.length) return outcome
    const warn = (p: Poll, reason: string) =>
      outcome.warnings.push({ institute: canonicalInstitute(p.institute), label: waveLabel(p), reason })
    if (!(await pdf.isAvailable())) {
      for (const p of waves) warn(p, 'Ghostscript (gs) introuvable')
      return outcome
    }
    for (const p of waves) {
      const result = await this.extractWave(p, candidates)
      if ('entry' in result) outcome.entries.push(result.entry)
      else warn(p, result.reason)
    }
    return outcome
  }

  /** Extrait la saisie d'une vague ; ne lève jamais (toute erreur devient la raison de l'échec). */
  private async extractWave(p: Poll, candidates: readonly KnownCandidate[]): Promise<WaveResult> {
    try {
      const extract = this.options.reader.extractorFor(p.institute)!
      const failures: string[] = []
      const { links, synthesisText } = await this.findReportLinks(p, failures)
      if (!links.length) {
        return { reason: `aucun rapport PDF trouvé${failures.length ? ` (${failures.join(' ; ')})` : ''}` }
      }
      const found = await this.readReports(p, extract, links, candidates, synthesisText, failures)
      return found ? { entry: found } : { reason: failures.join(' ; ') }
    } catch (e) {
      return { reason: reasonOf(e) }
    }
  }

  /** Liens vers des rapports PDF trouvés dans les pages de la vague ; les pages illisibles alimentent `failures`. */
  private async findReportLinks(
    p: Poll,
    failures: string[],
  ): Promise<{ links: string[]; synthesisText: string | undefined }> {
    const { reports, reader } = this.options
    const links: string[] = []
    let synthesisText: string | undefined
    for (const page of pagesOf(p)) {
      try {
        const html = await reports.html(page.url)
        if (page.synthesis) synthesisText = reader.htmlToText(html)
        for (const l of reader.findReportLinks(html, page.url)) if (!links.includes(l)) links.push(l)
      } catch (e) {
        failures.push(`${page.url} : ${reasonOf(e)}`)
      }
    }
    return { links, synthesisText }
  }

  /** Premier rapport dont l'extraction réussit ; les échecs sont consignés dans `failures`. */
  private async readReports(
    p: Poll,
    extract: Extractor,
    links: string[],
    candidates: readonly KnownCandidate[],
    synthesisText: string | undefined,
    failures: string[],
  ): Promise<ChoiceUncertaintyEntry | undefined> {
    const { reports, pdf } = this.options
    for (const url of links.slice(0, MAX_REPORT_LINKS)) {
      try {
        const bytes = await reports.pdf(url)
        if (bytes.length > MAX_PDF_BYTES) throw new Error('PDF trop volumineux')
        if (String.fromCharCode(...bytes.slice(0, 4)) !== '%PDF') throw new Error('ce n’est pas un PDF')
        const result = extract({ poll: p, pages: await pdf.pages(bytes), pdfUrl: url, candidates, synthesisText })
        if (result.ok) return result.entry
        failures.push(`${url} : ${result.reason}`)
      } catch (e) {
        failures.push(`${url} : ${reasonOf(e)}`)
      }
    }
    return undefined
  }
}
