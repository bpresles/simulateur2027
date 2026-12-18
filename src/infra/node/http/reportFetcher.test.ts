import { describe, expect, it, vi } from 'vitest'
import type { Http } from './fetchText'
import { createReportFetcher } from './reportFetcher'

const httpReturning = (res: Partial<Response>): Http => ({ get: vi.fn(), getOk: vi.fn(async () => res as Response) })

describe('createReportFetcher', () => {
  it('html : texte de la réponse, accept HTML et délai de 30 s', async () => {
    const http = httpReturning({ text: async () => '<p>x</p>' })

    await expect(createReportFetcher({ http }).html('https://r')).resolves.toBe('<p>x</p>')
    expect(http.getOk).toHaveBeenCalledTimes(1)
    expect(http.getOk).toHaveBeenCalledWith('https://r', { accept: 'text/html,*/*', timeoutMs: 30_000 })
  })

  it('pdf : octets de la réponse, accept PDF et délai de 30 s', async () => {
    const http = httpReturning({ arrayBuffer: async () => new Uint8Array([1, 2]).buffer })

    await expect(createReportFetcher({ http }).pdf('https://r.pdf')).resolves.toEqual(new Uint8Array([1, 2]))
    expect(http.getOk).toHaveBeenCalledWith('https://r.pdf', { accept: 'application/pdf,*/*', timeoutMs: 30_000 })
  })

  it('propage le statut non OK', async () => {
    const http: Http = { get: vi.fn(), getOk: vi.fn().mockRejectedValue(new Error('HTTP 404')) }

    await expect(createReportFetcher({ http }).html('https://r')).rejects.toThrow('HTTP 404')
    await expect(createReportFetcher({ http }).pdf('https://r')).rejects.toThrow('HTTP 404')
  })
})
