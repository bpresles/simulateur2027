// @vitest-environment jsdom
import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useTheme } from './theme'

const KEY = 'simulateur2027:theme'

function stubMatchMedia(matches: boolean) {
  const mq = { matches, addEventListener: vi.fn(), removeEventListener: vi.fn() }
  vi.stubGlobal('matchMedia', vi.fn(() => mq))
  return mq
}

describe('useTheme', () => {
  beforeEach(() => {
    localStorage.clear()
    delete document.documentElement.dataset.theme
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it.each([
    ['rien de stocké', null, false, 'system', 'light'],
    ['rien de stocké, système sombre', null, true, 'system', 'dark'],
    ['valeur inconnue stockée', 'bleu', true, 'system', 'dark'],
    ['clair stocké (le système sombre est ignoré)', 'light', true, 'light', 'light'],
    ['sombre stocké', 'dark', false, 'dark', 'dark'],
  ])('préférence initiale : %s', (_label, stored, systemDark, preference, theme) => {
    if (stored) localStorage.setItem(KEY, stored)
    stubMatchMedia(systemDark)

    const { result } = renderHook(() => useTheme())

    expect(result.current.preference).toBe(preference)
    expect(document.documentElement.dataset.theme).toBe(theme)
  })

  it('préférence système : écoute le changement de thème du système et le retire au démontage', () => {
    const mq = stubMatchMedia(false)
    const { unmount } = renderHook(() => useTheme())
    expect(mq.addEventListener).toHaveBeenCalledTimes(1)
    const [type, onChange] = mq.addEventListener.mock.calls[0]!
    expect(type).toBe('change')

    mq.matches = true
    act(() => (onChange as () => void)())
    expect(document.documentElement.dataset.theme).toBe('dark')

    unmount()
    expect(mq.removeEventListener).toHaveBeenCalledWith('change', onChange)
  })

  it('préférence explicite : n\'écoute pas le système', () => {
    localStorage.setItem(KEY, 'dark')
    const mq = stubMatchMedia(false)

    renderHook(() => useTheme())

    expect(mq.addEventListener).not.toHaveBeenCalled()
  })

  it.each([
    ['dark', 'dark', 'dark'],
    ['light', 'light', 'light'],
  ] as const)('setPreference(%s) : stocke et applique', (pref, stored, theme) => {
    stubMatchMedia(false)
    const { result } = renderHook(() => useTheme())

    act(() => result.current.setPreference(pref))

    expect(localStorage.getItem(KEY)).toBe(stored)
    expect(result.current.preference).toBe(pref)
    expect(document.documentElement.dataset.theme).toBe(theme)
  })

  it('setPreference(system) : efface le choix stocké', () => {
    localStorage.setItem(KEY, 'dark')
    stubMatchMedia(true)
    const { result } = renderHook(() => useTheme())

    act(() => result.current.setPreference('system'))

    expect(localStorage.getItem(KEY)).toBeNull()
    expect(result.current.preference).toBe('system')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('stockage indisponible : lecture par défaut « system », choix valable pour la session', () => {
    stubMatchMedia(false)
    vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('bloqué')
    })
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('bloqué')
    })
    const { result } = renderHook(() => useTheme())
    expect(result.current.preference).toBe('system')

    act(() => result.current.setPreference('dark'))

    expect(result.current.preference).toBe('dark')
    expect(document.documentElement.dataset.theme).toBe('dark')
  })
})
