import type { NoticeIndexSource } from '../../../application/notices/CheckNotices'
import { FEEDS } from '../../../domain/sync/sourceCatalog'
import { parseNoticeIndex } from '../../sources/commissionNotices'
import type { Http } from '../http/fetchText'

/** Liste des notices de la Commission des sondages (délai de 15 s). */
export const createNoticeIndexSource = ({ http }: { http: Http }): NoticeIndexSource => ({
  async fetchNotices() {
    const res = await http.get(FEEDS.notices.url, { timeoutMs: 15_000 })
    return res.ok ? parseNoticeIndex(await res.text()) : []
  },
})
