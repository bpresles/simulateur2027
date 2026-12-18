// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Link } from './Link'
import { navigate, routeFromPath } from './router'

vi.mock('./router', () => ({
  PATHS: { simulateur: '/', methodologie: '/methodologie' },
  navigate: vi.fn(),
  routeFromPath: vi.fn(),
}))

describe('Link', () => {
  const scrollTo = vi.fn()

  beforeEach(() => {
    vi.clearAllMocks()
    vi.stubGlobal('scrollTo', scrollTo)
    document.body.innerHTML = ''
  })
  afterEach(() => {
    cleanup()
    vi.unstubAllGlobals()
  })

  it.each([
    ['sans ancre', 'simulateur', undefined, '/'],
    ['avec ancre', 'methodologie', 'sources', '/methodologie#sources'],
  ] as const)('href %s', (_label, to, hash, href) => {
    render(<Link to={to} hash={hash}>texte</Link>)

    expect(screen.getByRole('link', { name: 'texte' }).getAttribute('href')).toBe(href)
  })

  it('aria-current et classe selon les propriétés', () => {
    render(<Link to="simulateur" current className="nav">a</Link>)

    const link = screen.getByRole('link')
    expect(link.getAttribute('aria-current')).toBe('page')
    expect(link.className).toBe('nav')
  })

  it('pas d\'aria-current par défaut', () => {
    render(<Link to="simulateur">a</Link>)

    expect(screen.getByRole('link').hasAttribute('aria-current')).toBe(false)
  })

  it.each([
    ['meta', { metaKey: true }],
    ['ctrl', { ctrlKey: true }],
    ['shift', { shiftKey: true }],
    ['alt', { altKey: true }],
    ['bouton du milieu', { button: 1 }],
  ])('clic modifié (%s) : laisse faire le navigateur', (_label, init) => {
    // Le lien n'appelle pas preventDefault ; on l'empêche en aval pour que jsdom ne simule pas de navigation.
    const swallow = (e: Event) => e.preventDefault()
    document.addEventListener('click', swallow)
    render(<Link to="methodologie">a</Link>)

    fireEvent.click(screen.getByRole('link'), init)
    document.removeEventListener('click', swallow)

    expect(navigate).not.toHaveBeenCalled()
  })

  it('clic vers une autre page : navigue sans défiler', () => {
    vi.mocked(routeFromPath).mockReturnValue('simulateur')
    render(<Link to="methodologie" hash="sources">a</Link>)

    const notPrevented = fireEvent.click(screen.getByRole('link'))

    expect(notPrevented).toBe(false)
    expect(navigate).toHaveBeenCalledTimes(1)
    expect(navigate).toHaveBeenCalledWith('methodologie', 'sources')
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('clic sur la page courante avec ancre présente : défilement doux vers l\'ancre', () => {
    vi.mocked(routeFromPath).mockReturnValue('methodologie')
    const target = document.createElement('div')
    target.id = 'sources'
    target.scrollIntoView = vi.fn()
    document.body.append(target)
    render(<Link to="methodologie" hash="sources">a</Link>)

    fireEvent.click(screen.getByRole('link'))

    expect(target.scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth' })
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it.each([
    ['ancre introuvable', 'absente'],
    ['sans ancre', undefined],
  ])('clic sur la page courante, %s : retour doux en haut', (_label, hash) => {
    vi.mocked(routeFromPath).mockReturnValue('methodologie')
    render(<Link to="methodologie" hash={hash}>a</Link>)

    fireEvent.click(screen.getByRole('link'))

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' })
  })
})
