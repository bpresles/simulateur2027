import { beforeEach, describe, expect, it, vi } from 'vitest'
import { SyncAbortedError } from '../../../domain/sync/errors'
import type { PollPageReader } from '../../../domain/sync/pollPage'
import { FEEDS } from '../../../domain/sync/sourceCatalog'
import { wikipediaPageReader } from '../../sources/wikipedia'
import type { Http } from '../http/fetchText'
import { createWikipediaPageSource } from './wikipediaPageSource'

vi.mock('../../sources/wikipedia', () => ({ wikipediaPageReader: vi.fn() }))

describe('createWikipediaPageSource', () => {
  beforeEach(() => vi.clearAllMocks())

  it('réponse OK : lecteur construit sur le wikitext, sans délai', async () => {
    const reader = { read: 1 } as unknown as PollPageReader
    vi.mocked(wikipediaPageReader).mockReturnValue(reader)
    const http: Http = { getOk: vi.fn(), get: vi.fn(async () => ({ ok: true, text: async () => 'wikitext' }) as Response) }

    await expect(createWikipediaPageSource({ http }).fetch()).resolves.toBe(reader)
    expect(http.get).toHaveBeenCalledTimes(1)
    expect(http.get).toHaveBeenCalledWith(FEEDS.wikipedia.url)
    expect(wikipediaPageReader).toHaveBeenCalledWith('wikitext')
  })

  it.each([
    ['une Error', new Error('DNS'), 'DNS'],
    ['une valeur quelconque', 'panne', 'panne'],
  ])('injoignable (%s) : SyncAbortedError', async (_label, failure, text) => {
    const http: Http = { getOk: vi.fn(), get: vi.fn().mockRejectedValue(failure) }

    const error = await createWikipediaPageSource({ http }).fetch().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SyncAbortedError)
    expect((error as Error).message).toBe(`Wikipedia injoignable (${text}).`)
    expect(wikipediaPageReader).not.toHaveBeenCalled()
  })

  it('statut non OK : SyncAbortedError avec le statut', async () => {
    const http: Http = { getOk: vi.fn(), get: vi.fn(async () => ({ ok: false, status: 503 }) as Response) }

    const error = await createWikipediaPageSource({ http }).fetch().catch((e: unknown) => e)

    expect(error).toBeInstanceOf(SyncAbortedError)
    expect((error as Error).message).toBe('Wikipedia : HTTP 503.')
  })
})
