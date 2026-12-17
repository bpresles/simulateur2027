import type { PublicationSource } from '../../../application/sync/ports'
import { FEEDS, SYNTHESES } from '../../../domain/sync/sourceCatalog'
import { parseNoticeIndex } from '../../sources/commissionNotices'
import { parseFeed } from '../../sources/rssFeed'
import type { Http } from '../http/fetchText'

/** Notices de la Commission et flux des instituts, en parallèle, chacun facultatif (délai de 20 s). */
export const createPublicationSource = ({ http }: { http: Http }): PublicationSource => ({
  async fetchLinkSources() {
    const warnings: string[] = []
    const optionalResponse = async (label: string, url: string): Promise<Response | null> => {
      try {
        return await http.getOk(url, { timeoutMs: 20_000 })
      } catch (e) {
        warnings.push(`${label} injoignable (${e instanceof Error ? e.message : String(e)})`)
        return null
      }
    }
    const optional = async (label: string, url: string): Promise<string> =>
      (await (await optionalResponse(label, url))?.text()) ?? ''
    const [noticeIndex, ...feeds] = await Promise.all([
      optional('Liste des notices de la Commission des sondages', FEEDS.notices.url),
      ...Object.entries(SYNTHESES).map(([institute, { url }]) => optional(`Flux ${institute}`, url)),
    ])
    const links = {
      notices: parseNoticeIndex(noticeIndex!),
      publications: Object.fromEntries(
        Object.keys(SYNTHESES).map((institute, i) => [institute, parseFeed(feeds[i]!)]),
      ),
    }
    return { links, warnings }
  },
})
