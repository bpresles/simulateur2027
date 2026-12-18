import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHttp } from './fetchText'

describe('createHttp', () => {
  const fetchMock = vi.fn()
  const response = (status: number) => ({ ok: status < 400, status }) as Response

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('fetch', fetchMock)
    fetchMock.mockResolvedValue(response(200))
  })
  afterEach(() => vi.unstubAllGlobals())

  it('get : user-agent seul, sans délai, sans contrôle du statut', async () => {
    const res = response(503)
    fetchMock.mockResolvedValue(res)

    await expect(createHttp({ userAgent: 'ua' }).get('https://x')).resolves.toBe(res)
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(fetchMock).toHaveBeenCalledWith('https://x', { headers: { 'user-agent': 'ua' } })
  })

  it('get : ajoute accept et un signal de délai quand ils sont demandés', async () => {
    const timeout = vi.spyOn(AbortSignal, 'timeout')

    await createHttp({ userAgent: 'ua' }).get('https://x', { accept: 'text/html', timeoutMs: 500 })

    expect(timeout).toHaveBeenCalledWith(500)
    const init = fetchMock.mock.calls[0]![1] as RequestInit
    expect(init.headers).toEqual({ 'user-agent': 'ua', accept: 'text/html' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it('getOk : renvoie la réponse OK', async () => {
    const res = response(200)
    fetchMock.mockResolvedValue(res)

    await expect(createHttp({ userAgent: 'ua' }).getOk('https://x')).resolves.toBe(res)
  })

  it('getOk : un statut non OK lève « HTTP <statut> »', async () => {
    fetchMock.mockResolvedValue(response(404))

    await expect(createHttp({ userAgent: 'ua' }).getOk('https://x')).rejects.toThrow('HTTP 404')
  })

  it('getOk : propage l\'échec réseau', async () => {
    fetchMock.mockRejectedValue(new Error('réseau'))

    await expect(createHttp({ userAgent: 'ua' }).getOk('https://x')).rejects.toThrow('réseau')
  })
})
