// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { navigate, PATHS, routeFromPath, useRoute } from './router'

describe('routeFromPath', () => {
  it.each([
    ['/', 'simulateur'],
    ['/methodologie', 'methodologie'],
    ['/methodologie/', 'methodologie'],
    ['/methodologie///', 'methodologie'],
    ['/autre', 'simulateur'],
    ['/methodologie/suite', 'simulateur'],
    ['', 'simulateur'],
  ])('%s -> %s', (path, route) => {
    expect(routeFromPath(path)).toBe(route)
  })
})

describe('navigate', () => {
  beforeEach(() => {
    vi.spyOn(window.history, 'pushState')
    vi.spyOn(window, 'dispatchEvent')
  })
  afterEach(() => vi.restoreAllMocks())

  it.each([
    ['simulateur', undefined, '/'],
    ['methodologie', undefined, '/methodologie'],
    ['methodologie', 'sources', '/methodologie#sources'],
  ] as const)('navigate(%s, %s) pousse %s et notifie', (route, hash, url) => {
    navigate(route, hash)

    expect(window.history.pushState).toHaveBeenCalledTimes(1)
    expect(window.history.pushState).toHaveBeenCalledWith(null, '', url)
    expect(window.dispatchEvent).toHaveBeenCalledTimes(1)
    expect(vi.mocked(window.dispatchEvent).mock.calls[0]![0].type).toBe('simulateur2027:navigate')
  })
})

describe('useRoute', () => {
  const scrollTo = vi.fn()

  beforeEach(() => {
    vi.stubGlobal('scrollTo', scrollTo)
    window.history.replaceState(null, '', '/')
    document.body.innerHTML = ''
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.clearAllMocks()
  })

  it('route initiale depuis l\'URL, titre de l\'onglet et retour en haut de page', () => {
    window.history.replaceState(null, '', PATHS.methodologie)

    const { result } = renderHook(() => useRoute())

    expect(result.current).toBe('methodologie')
    expect(document.title).toBe('Méthodologie – simulateur présidentielle 2027')
    expect(scrollTo).toHaveBeenCalledTimes(1)
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('suit navigate() et popstate, avec défilement vers l\'ancre existante', () => {
    const anchor = document.createElement('div')
    anchor.id = 'sources 1'
    anchor.scrollIntoView = vi.fn()
    document.body.append(anchor)
    const { result } = renderHook(() => useRoute())
    expect(document.title).toBe('Présidentielle 2027 – simulateur')

    act(() => navigate('methodologie', 'sources%201'))

    expect(result.current).toBe('methodologie')
    expect(anchor.scrollIntoView).toHaveBeenCalledTimes(1)

    window.history.replaceState(null, '', '/')
    act(() => {
      window.dispatchEvent(new PopStateEvent('popstate'))
    })

    expect(result.current).toBe('simulateur')
    expect(document.title).toBe('Présidentielle 2027 – simulateur')
  })

  it('ancre introuvable : retour en haut de page', () => {
    const { result } = renderHook(() => useRoute())
    scrollTo.mockClear()

    act(() => navigate('methodologie', 'absente'))

    expect(result.current).toBe('methodologie')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('retire ses écouteurs au démontage', () => {
    const remove = vi.spyOn(window, 'removeEventListener')
    const { unmount } = renderHook(() => useRoute())

    unmount()

    expect(remove.mock.calls.map(([type]) => type).sort()).toEqual(['popstate', 'simulateur2027:navigate'])
  })
})
