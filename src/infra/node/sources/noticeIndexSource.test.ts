import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FEEDS } from '../../../domain/sync/sourceCatalog'
import type { NoticeEntry } from '../../../domain/sync/links'
import { parseNoticeIndex } from '../../sources/commissionNotices'
import type { Http } from '../http/fetchText'
import { createNoticeIndexSource } from './noticeIndexSource'

vi.mock('../../sources/commissionNotices', () => ({ parseNoticeIndex: vi.fn() }))

describe('createNoticeIndexSource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('réponse OK : analyse la page avec un délai de 15 s', async () => {
    const notices = [{ id: 1 }] as unknown as NoticeEntry[]
    vi.mocked(parseNoticeIndex).mockReturnValue(notices)
    const http: Http = { getOk: vi.fn(), get: vi.fn(async () => ({ ok: true, text: async () => '<html/>' }) as Response) }

    await expect(createNoticeIndexSource({ http }).fetchNotices()).resolves.toBe(notices)
    expect(http.get).toHaveBeenCalledWith(FEEDS.notices.url, { timeoutMs: 15_000 })
    expect(parseNoticeIndex).toHaveBeenCalledWith('<html/>')
  })

  it('réponse non OK : liste vide sans analyse', async () => {
    const http: Http = { getOk: vi.fn(), get: vi.fn(async () => ({ ok: false }) as Response) }

    await expect(createNoticeIndexSource({ http }).fetchNotices()).resolves.toEqual([])
    expect(parseNoticeIndex).not.toHaveBeenCalled()
  })

  it('propage l\'échec réseau', async () => {
    const http: Http = { getOk: vi.fn(), get: vi.fn().mockRejectedValue(new Error('timeout')) }

    await expect(createNoticeIndexSource({ http }).fetchNotices()).rejects.toThrow('timeout')
  })
})
