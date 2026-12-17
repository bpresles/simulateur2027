import type { Extractor } from '../../domain/choiceUncertainty/extraction'

/** Téléchargement des pages et rapports des instituts. */
export interface ReportFetcher {
  /** Lève sur erreur réseau ou statut non OK (« HTTP 404 »). */
  html(url: string): Promise<string>
  /** Lève sur erreur réseau ou statut non OK (« HTTP 404 »). */
  pdf(url: string): Promise<Uint8Array>
}

/** Texte des pages d'un PDF. */
export interface PdfTextReader {
  isAvailable(): Promise<boolean>
  pages(pdf: Uint8Array): Promise<string[]>
}

/** Lecture des formats des rapports : extracteur de l'institut, texte d'une page HTML, liens vers les PDF. */
export interface ReportReader {
  extractorFor(institute: string): Extractor | undefined
  htmlToText(html: string): string
  findReportLinks(html: string, baseUrl: string): string[]
}
