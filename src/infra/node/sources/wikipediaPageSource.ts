import type { PollPageSource } from '../../../application/sync/ports'
import { SyncAbortedError } from '../../../domain/sync/errors'
import { FEEDS } from '../../../domain/sync/sourceCatalog'
import { wikipediaPageReader } from '../../sources/wikipedia'
import type { Http } from '../http/fetchText'

/** Page Wikipedia des sondages (wikitext brut), sans délai : une indisponibilité interrompt la synchronisation. */
export const createWikipediaPageSource = ({ http }: { http: Http }): PollPageSource => ({
  async fetch() {
    const res = await http
      .get(FEEDS.wikipedia.url)
      .catch((e: unknown) => {
        throw new SyncAbortedError(`Wikipedia injoignable (${e instanceof Error ? e.message : String(e)}).`)
      })
    if (!res.ok) throw new SyncAbortedError(`Wikipedia : HTTP ${res.status}.`)
    return wikipediaPageReader(await res.text())
  },
})
