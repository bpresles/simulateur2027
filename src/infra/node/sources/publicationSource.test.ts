import { beforeEach, describe, expect, it, vi } from 'vitest'
import { FEEDS, SYNTHESES } from '../../../domain/sync/sourceCatalog'
import { parseNoticeIndex } from '../../sources/commissionNotices'
import { parseFeed } from '../../sources/rssFeed'
import type { Http } from '../http/fetchText'
import { createPublicationSource } from './publicationSource'

vi.mock('../../sources/commissionNotices', () => ({ parseNoticeIndex: vi.fn() }))
vi.mock('../../sources/rssFeed', () => ({ parseFeed: vi.fn() }))

const institutes = Object.keys(SYNTHESES)
const ok = (text: string) => ({ text: async () => text }) as Response

describe('createPublicationSource', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(parseNoticeIndex).mockImplementation((t) => [`notices:${t}`] as never)
    vi.mocked(parseFeed).mockImplementation((t) => [`flux:${t}`] as never)
  })

  it('télécharge la liste des notices et chaque flux (délai de 20 s) et les analyse', async () => {
    const http: Http = {
      get: vi.fn(),
      getOk: vi.fn(async (url: string) => ok(`txt:${url}`)),
    }

    const { links, warnings } = await createPublicationSource({ http }).fetchLinkSources()

    expect(warnings).toEqual([])
    expect(http.getOk).toHaveBeenCalledTimes(1 + institutes.length)
    expect(http.getOk).toHaveBeenCalledWith(FEEDS.notices.url, { timeoutMs: 20_000 })
    for (const [institute, { url }] of Object.entries(SYNTHESES)) {
      expect(http.getOk).toHaveBeenCalledWith(url, { timeoutMs: 20_000 })
      expect(links.publications[institute]).toEqual([`flux:txt:${url}`])
    }
    expect(links.notices).toEqual([`notices:txt:${FEEDS.notices.url}`])
  })

  it.each([
    ['une Error', new Error('HTTP 500'), 'HTTP 500'],
    ['une valeur quelconque', 'panne', 'panne'],
  ])('sources injoignables (%s) : avertissements et texte vide analysé', async (_label, failure, text) => {
    const http: Http = { get: vi.fn(), getOk: vi.fn().mockRejectedValue(failure) }

    const { links, warnings } = await createPublicationSource({ http }).fetchLinkSources()

    expect(warnings).toEqual([
      `Liste des notices de la Commission des sondages injoignable (${text})`,
      ...institutes.map((i) => `Flux ${i} injoignable (${text})`),
    ])
    expect(parseNoticeIndex).toHaveBeenCalledWith('')
    expect(parseFeed).toHaveBeenCalledTimes(institutes.length)
    expect(parseFeed).toHaveBeenCalledWith('')
    expect(links.notices).toEqual(['notices:'])
  })
})
