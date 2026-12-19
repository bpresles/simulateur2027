// @vitest-environment jsdom
// Tests unitaires des contrôles de base (Switch, Checkbox, Segmented, TextButton) : interactions
// souris via Testing Library, sans store ni données. Le Slider Radix n'est pas couvert ici : son
// interaction repose sur des pointer events que jsdom ne simule pas fidèlement, et sa garde
// `v !== undefined` est défensive (Radix fournit toujours une valeur définie).
//
// Limite jsdom connue : un clic synthétique (dispatchEvent) atteint même un contrôle `disabled`,
// donc l'absence d'effet d'un clic sur un contrôle désactivé n'est pas testable ici — on asserte
// l'attribut `disabled` et les classes d'état à la place.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Checkbox, Segmented, Switch, TextButton } from './controls'

afterEach(cleanup)

describe('Switch', () => {
  it('bascule au clic et expose label, description et aria-checked', () => {
    const onCheckedChange = vi.fn()
    render(
      <Switch
        id="sw-front"
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Front républicain"
        description="Appliqué aux reports"
      />,
    )
    const sw = screen.getByRole('switch', { name: /Front républicain/ })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    expect(screen.getByText('Appliqué aux reports')).toBeTruthy()

    act(() => fireEvent.click(sw))
    expect(onCheckedChange).toHaveBeenCalledTimes(1)
    expect(onCheckedChange).toHaveBeenCalledWith(true)
  })

  it('avec aside : le lien ne bascule pas le switch, un clic sur le label si', () => {
    const onCheckedChange = vi.fn()
    render(
      <Switch
        id="sw-reports"
        checked
        onCheckedChange={onCheckedChange}
        label="Reports 2027"
        description="Source déclarative"
        aside={<a href="#source">détail</a>}
      />,
    )
    // L'aside est placé hors du <label> : cliquer le lien ne doit pas basculer le switch.
    act(() => fireEvent.click(screen.getByRole('link', { name: 'détail' })))
    expect(onCheckedChange).not.toHaveBeenCalled()

    // jsdom forward l'activation d'un <label for> vers son contrôle (comportement HTML standard).
    act(() => fireEvent.click(screen.getByText('Reports 2027')))
    expect(onCheckedChange).toHaveBeenCalledTimes(1)
    expect(onCheckedChange).toHaveBeenCalledWith(false)
  })

  it('désactivé : attribut disabled et conteneur atténué', () => {
    const onCheckedChange = vi.fn()
    const { container } = render(
      <Switch id="sw-off" checked={false} onCheckedChange={onCheckedChange} label="Option" disabled />,
    )
    const sw = screen.getByRole('switch', { name: /Option/ }) as HTMLButtonElement
    expect(sw.disabled).toBe(true)
    expect(sw.getAttribute('data-disabled')).toBe('')
    expect((container.firstChild as HTMLElement).className).toContain('opacity-50')
  })
})

describe('Checkbox', () => {
  it('bascule au clic natif, affiche la description et gère l’état désactivé', () => {
    const onCheckedChange = vi.fn()
    const { rerender } = render(
      <Checkbox
        id="cb-vote"
        checked={false}
        onCheckedChange={onCheckedChange}
        label="Vote utile"
        description="Par bloc"
      />,
    )
    const cb = screen.getByRole('checkbox', { name: /Vote utile/ }) as HTMLInputElement
    expect(cb.checked).toBe(false)

    act(() => fireEvent.click(cb))
    expect(onCheckedChange).toHaveBeenCalledTimes(1)
    expect(onCheckedChange).toHaveBeenCalledWith(true)
    expect(screen.getByText('Par bloc')).toBeTruthy()

    rerender(
      <Checkbox id="cb-vote" checked={false} onCheckedChange={onCheckedChange} label="Vote utile" disabled />,
    )
    const disabled = screen.getByRole('checkbox', { name: /Vote utile/ }) as HTMLInputElement
    expect(disabled.disabled).toBe(true)
    expect(screen.getByText('Vote utile').closest('label')!.className).toContain('cursor-not-allowed')
  })
})

describe('Segmented', () => {
  it('appelle onValueChange sur une option inactive et ignore le clic sur l’option active', () => {
    const onValueChange = vi.fn()
    render(
      <Segmented
        value="today"
        onValueChange={onValueChange}
        label="Horizon"
        options={[
          { value: 'today', label: 'Aujourd’hui' },
          { value: 'projection', label: 'Projection avril 2027', hint: 'Vote utile par bloc' },
        ]}
      />,
    )
    const group = screen.getByRole('radiogroup', { name: 'Horizon' })
    const today = within(group).getByRole('radio', { name: 'Aujourd’hui' })
    const projection = within(group).getByRole('radio', { name: 'Projection avril 2027' })
    expect(today.getAttribute('aria-checked')).toBe('true')
    expect(projection.getAttribute('aria-checked')).toBe('false')
    expect(projection.getAttribute('title')).toBe('Vote utile par bloc')

    act(() => fireEvent.click(projection))
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith('projection')

    // Clic sur l'option déjà active : Radix (type="single") émet une valeur vide, ignorée par la garde `v &&`.
    act(() => fireEvent.click(today))
    expect(onValueChange).toHaveBeenCalledTimes(1)
  })
})

describe('TextButton', () => {
  it('déclenche onClick au clic', () => {
    const onClick = vi.fn()
    render(<TextButton onClick={onClick}>Réinitialiser</TextButton>)
    const btn = screen.getByRole('button', { name: 'Réinitialiser' })
    expect(btn.className).toContain('link')

    act(() => fireEvent.click(btn))
    expect(onClick).toHaveBeenCalledTimes(1)
  })
})
