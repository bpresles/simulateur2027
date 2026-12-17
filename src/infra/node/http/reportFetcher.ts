import type { ReportFetcher } from '../../../application/choiceUncertainty/ports'
import type { Http } from './fetchText'

/** Pages et rapports des instituts (en-tête accept selon le format, délai de 30 s). */
export const createReportFetcher = ({ http }: { http: Http }): ReportFetcher => ({
  html: async (url) => (await http.getOk(url, { accept: 'text/html,*/*', timeoutMs: 30_000 })).text(),
  pdf: async (url) =>
    new Uint8Array(await (await http.getOk(url, { accept: 'application/pdf,*/*', timeoutMs: 30_000 })).arrayBuffer()),
})
