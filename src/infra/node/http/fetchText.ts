// Aide des adaptateurs réseau : GET avec user-agent, délai maximal et contrôle du statut.

export interface HttpGetOptions {
  /** Délai maximal (ms) ; sans délai, la requête attend la réponse. */
  timeoutMs?: number
  accept?: string
}

export interface Http {
  /** GET avec user-agent ; le statut n'est pas contrôlé. */
  get(url: string, options?: HttpGetOptions): Promise<Response>
  /** GET dont un statut non OK lève « HTTP <statut> ». */
  getOk(url: string, options?: HttpGetOptions): Promise<Response>
}

export function createHttp({ userAgent }: { userAgent: string }): Http {
  const get: Http['get'] = (url, { timeoutMs, accept } = {}) =>
    fetch(url, {
      headers: { 'user-agent': userAgent, ...(accept ? { accept } : {}) },
      ...(timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {}),
    })
  return {
    get,
    getOk: async (url, options) => {
      const res = await get(url, options)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      return res
    },
  }
}
