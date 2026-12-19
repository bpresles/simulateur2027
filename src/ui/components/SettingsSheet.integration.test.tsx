// @vitest-environment jsdom
// Feuille de réglages avancés (SettingsSheet) : cycle de vie (onglets, fermeture, reset), édition des
// reports de 2nd tour (clamp, somme plafonnée à 100, abstention déduite), provenance, projection
// (pôles, horizon, amortissements, mode « Centre + Droite » fusionné, pivot), paramètres de 2nd tour
// (plage LFI, nouveaux votants, fidélité) et reports des petits candidats.
//
// Données FIGÉES : composition/web est mocké hermétiquement pour exposer frozenDataDecember
// (instantané du 10/12/2026, src/test/frozenData.ts). SettingsSheet, candidates.ts, les sous-composants
// et ce test partagent ainsi le MÊME objet de données, sans dépendre des JSON vivants resynchronisés.
// Le résultat est simulé une fois (Monte-Carlo réduit à 1 tirage) puis passé en prop statique ; les
// branches absentes des données figées sont exercées via des resultOverride synthétiques minimaux.
// Aucun early return ni embranchement acceptant deux issues : les préconditions sur les données figées
// échouent bruyamment (expect …) plutôt que de sauter des assertions silencieusement.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { act, useState } from 'react'
import { defaultSettings, simulate } from '../../domain/simulation/simulate'
import { DEFAULT_LFI_LEFT_TRANSFER_RANGE, effectiveProfiles } from '../../domain/secondRound/transfers'
import type { SimulationResult } from '../../domain/shared/types'
import { useSettings } from '../../state/settingsStore'
import { frozenDataDecember } from '../../test/frozenData'
import { BLOC_LABELS, BLOC_VOTERS, MINOR_CANDIDATES } from '../candidates'
import { num, pct } from '../format'
import { SettingsSheet } from './SettingsSheet'
import type { SettingsTab } from './SettingsSheet'

// Mock hermétique de la racine de composition : tout le graphe de composants (SettingsSheet,
// candidates.ts, AllianceSwitches, RepublicanFrontControls, BetweenRoundsBiasControl, Provenance)
// lit simulationData depuis ce module ; il reçoit ici les données figées, identique à l'import
// statique de ce test (même instance de module).
vi.mock('../../composition/web', async () => {
  const { frozenDataDecember: frozen } = await import('../../test/frozenData')
  return { simulationData: frozen }
})

/** Résultat déterministe sur données figées (score central suffisant pour la feuille). */
const result: SimulationResult = simulate(frozenDataDecember, defaultSettings(), {
  monteCarloIterations: 1,
})

// Requis par @radix-ui/react-slider (react-use-size), absent de jsdom — même stub que ScenarioBar.integration.test.tsx.
beforeAll(() => {
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  )
})

afterAll(() => vi.unstubAllGlobals())

afterEach(() => {
  cleanup()
  act(() => {
    useSettings.getState().resetAll()
  })
})

function renderSheet(tab: SettingsTab, resultOverride?: SimulationResult) {
  return render(<SettingsSheet open onOpenChange={() => {}} result={resultOverride ?? result} tab={tab} />)
}

/** Onglet contrôlé par un état local, comme dans App.tsx. */
function TabHarness({ onOpenChange }: { onOpenChange: (v: boolean) => void }) {
  const [tab, setTab] = useState<SettingsTab>('reports')
  return <SettingsSheet open onOpenChange={onOpenChange} result={result} tab={tab} onTabChange={setTab} />
}

/** Radix Tabs s’active au mouseDown (bouton gauche), pas au click. */
const selectTab = (name: string) =>
  act(() => {
    fireEvent.mouseDown(screen.getByRole('tab', { name }), { button: 0, ctrlKey: false })
  })

/** Radix Slider se pilote au clavier sur le thumb (role="slider") : jsdom n’implémente pas le pointer capture. */
const pressArrow = (slider: HTMLElement, key = 'ArrowRight') =>
  act(() => {
    fireEvent.keyDown(slider, { key })
  })

/** Valeur courante lue sur le thumb Radix (attribut aria-valuenow). */
const ariaValue = (slider: HTMLElement) => Number(slider.getAttribute('aria-valuenow'))

/**
 * getByText normalise le texte des nœuds (espaces insécables fines U+202F de `pct` collapées en
 * espaces) mais PAS la chaîne recherchée : on applique la même normalisation à nos attendus.
 */
const collapsed = (text: string) => text.replace(/\s+/g, ' ').trim()

/** Ligne du tableau des reports contenant l’entrée « … vers le finaliste » d’un électorat. */
const transferRow = (voters: string) =>
  screen.getByRole('spinbutton', { name: `${voters} vers le finaliste, en %` }).closest('tr') as HTMLElement

/** Première option non « auto » d’un select de pivot (échec bruyant si aucune). */
function firstPivotOption(select: HTMLSelectElement): string {
  const chosen = Array.from(select.options)
    .map((o) => o.value)
    .find((v) => v !== 'auto')
  expect(chosen).toBeTruthy()
  return chosen!
}

describe('données figées (herméticité du mock composition/web)', () => {
  it('composition/web expose bien frozenDataDecember, pas les JSON vivants', async () => {
    // Garde-fou : sans le mock, les listes de candidats vivant/figé étant identiques, les tests
    // d’invariants passeraient quand même en silence. L’identité d’objet et l’asOf figé (10/12/2026,
    // contre 18/12/2026 pour le vivant) rendent toute re-connexion aux données vivantes bruyante.
    const { simulationData } = await import('../../composition/web')
    expect(simulationData).toBe(frozenDataDecember)
    expect(simulationData.polls.asOf).toBe('2026-12-10')
  })
})

describe('SettingsSheet : cycle de vie (onglets, fermeture, réinitialisation)', () => {
  it('navigue entre les onglets au mouseDown, ferme le dialogue et « Tout réinitialiser » rétablit les défauts', () => {
    const onOpenChange = vi.fn()
    render(<TabHarness onOpenChange={onOpenChange} />)

    // Onglet « reports » par défaut : éditeur de reports visible, projection absente.
    expect(screen.getByRole('radio', { name: 'LFI' })).toBeTruthy()
    expect(screen.queryByText('Horizon temporel')).toBeNull()

    selectTab('Projection 1er tour')
    expect(screen.getByText('Horizon temporel')).toBeTruthy()
    expect(screen.queryByRole('radio', { name: 'LFI' })).toBeNull()

    selectTab('Alliances')
    expect(screen.getByText(/retire le candidat rallié du 1er tour/)).toBeTruthy()
    // Les sondages figés du 10/12 testent des ralliements : des interrupteurs d’alliance sont rendus.
    expect(screen.getAllByRole('switch').length).toBeGreaterThan(0)

    selectTab('Reports et 2nd tour')
    expect(screen.getByRole('radio', { name: 'LFI' })).toBeTruthy()

    // Bouton « Fermer » du dialogue Radix.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Fermer' }))
    })
    expect(onOpenChange).toHaveBeenCalledWith(false)

    // « Tout réinitialiser » (pied de feuille, visible quel que soit l’onglet).
    act(() => {
      useSettings.getState().setTransferSource('declared2027')
      useSettings.getState().setFidelity(0.9)
      useSettings.getState().setProjectionEnabled(false)
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Tout réinitialiser' }))
    })
    expect(useSettings.getState()).toMatchObject({
      transferSource: 'legislatives2024',
      fidelity: null,
      projection: { enabled: true },
      lfiLeftTransferRange: [...DEFAULT_LFI_LEFT_TRANSFER_RANGE],
    })

    // Dialogue fermé : rien n’est monté dans le DOM.
    cleanup()
    render(<SettingsSheet open={false} onOpenChange={() => {}} result={result} tab="reports" />)
    expect(screen.queryByRole('dialog')).toBeNull()
  })
})

describe('SettingsSheet : onglet « Reports et 2nd tour »', () => {
  it('édite les reports d’un électorat : clamp 0–100, somme plafonnée à 100, abstention déduite, champ vide et Rétablir', () => {
    renderSheet('reports')
    const row = transferRow(BLOC_VOTERS.gauche)
    const finalist = screen.getByRole('spinbutton', { name: `${BLOC_VOTERS.gauche} vers le finaliste, en %` })
    const rn = screen.getByRole('spinbutton', { name: `${BLOC_VOTERS.gauche} vers le RN, en %` })
    const override = () => useSettings.getState().transferOverrides.lfi_rn?.gauche

    // Saisie simple : override enregistré, abstention complète à 100, badge « modifié » à la place de la provenance.
    act(() => {
      fireEvent.change(rn, { target: { value: '30' } })
    })
    expect(override()?.rn).toBe(30)
    const first = override()
    expect(first).toBeDefined()
    expect(first!.finalist + first!.rn + first!.abstention).toBeCloseTo(100, 10)
    expect(within(row).getByText('modifié')).toBeTruthy()
    expect(within(row).queryByText(/2022 ↔ 2017 ↔ 2024/)).toBeNull()

    // Somme > 100 : l’autre taux est ajusté pour plafonner le total à 100.
    act(() => {
      fireEvent.change(finalist, { target: { value: '90' } })
    })
    expect(override()).toEqual({ finalist: 90, rn: 10, abstention: 0 })

    // Clamp haut (150 → 100) puis bas (−5 → 0).
    act(() => {
      fireEvent.change(finalist, { target: { value: '150' } })
    })
    expect(override()).toEqual({ finalist: 100, rn: 0, abstention: 0 })
    act(() => {
      fireEvent.change(finalist, { target: { value: '-5' } })
    })
    expect(override()).toEqual({ finalist: 0, rn: 0, abstention: 100 })

    // Champ vidé : retombe sur la valeur par défaut effective, calculée ici comme le fait le composant
    // (mêmes données figées, mêmes réglages, overrides neutralisés).
    const s = useSettings.getState()
    const def = effectiveProfiles(frozenDataDecember.transfers, frozenDataDecember.declaredTransfers, {
      transferSource: s.transferSource,
      declaredWeight: s.declaredWeight,
      republicanFront: s.republicanFront,
      transferOverrides: {},
      fidelity: s.fidelity,
    }).lfi_rn.gauche
    act(() => {
      fireEvent.change(finalist, { target: { value: '' } })
    })
    expect(override()?.finalist).toBeCloseTo(def.finalist, 10)
    expect(override()?.rn).toBe(0)

    // « Rétablir » de la ligne : override supprimé, provenance réaffichée.
    act(() => {
      fireEvent.click(within(row).getByRole('button', { name: 'Rétablir' }))
    })
    expect(override()).toBeUndefined()
    expect(within(row).queryByText('modifié')).toBeNull()
    expect(within(row).getByText(/2022 ↔ 2017 ↔ 2024/)).toBeTruthy()

    // « Rétablir tous les paramètres de 2nd tour » : resetTransfers.
    act(() => {
      useSettings.getState().setFidelity(0.9)
      useSettings.getState().setTransferOverride('lfi_rn', 'centre', { finalist: 50, rn: 40, abstention: 10 })
    })
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir tous les paramètres de 2nd tour' }))
    })
    expect(useSettings.getState().transferOverrides).toEqual({})
    expect(useSettings.getState().fidelity).toBeNull()
  })

  it('affiche la provenance des taux non modifiés selon le bloc et la source de reports', () => {
    renderSheet('reports')
    const rowGauche = transferRow(BLOC_VOTERS.gauche)
    const rowEd = transferRow(BLOC_VOTERS.extreme_droite)
    const [lo, hi] = useSettings.getState().lfiLeftTransferRange

    // Profil lfi_rn par défaut : gauche hors LFI → interpolation 2022 ↔ 2017 ↔ 2024 + plage Monte-Carlo.
    expect(within(rowGauche).getByText(/2022 ↔ 2017 ↔ 2024/)).toBeTruthy()
    expect(within(rowGauche).getByText(new RegExp(`MC ${lo}–${hi}`))).toBeTruthy()
    // Extrême droite : note « MC 2017 ↔ 2022 », sans interpolation.
    expect(within(rowEd).getByText(/MC 2017 ↔ 2022/)).toBeTruthy()
    expect(within(rowEd).queryByText(/2022 ↔ 2017 ↔ 2024/)).toBeNull()

    // Source « Déclarations 2027 » : provenance déclarée hors extrême droite, interpolation masquée.
    act(() => {
      useSettings.getState().setTransferSource('declared2027')
    })
    const declareLabel = frozenDataDecember.transfers.sources.declare2027.label
    expect(within(rowGauche).getByText(declareLabel)).toBeTruthy()
    expect(within(rowGauche).queryByText(/2022 ↔ 2017 ↔ 2024/)).toBeNull()
    expect(within(rowEd).getByText(/MC 2017 ↔ 2022/)).toBeTruthy()
  })
})

describe('SettingsSheet : onglet « Projection 1er tour »', () => {
  it('affiche les parts de pivot dérivées du résultat figé, bascule l’horizon, règle les amortissements au clavier et rétablit la projection', () => {
    renderSheet('projection')

    // Les données figées contiennent les deux kinds de pôles (préconditions bruitées) ; chaque pôle doit
    // afficher son texte calculé depuis le résultat passé en prop (aucune valeur en dur).
    const poles = result.projection.poles
    expect(poles.some((p) => p.saturated)).toBe(true)
    expect(poles.some((p) => !p.saturated)).toBe(true)
    for (const pole of poles) {
      const expected = pole.saturated
        ? `déjà à ${pct(pole.shareBefore * 100, 0)} (seuil ${pct(pole.targetShare * 100, 0)})`
        : `part du pivot : ${pct(pole.shareBefore * 100, 0)} → ${pct(pole.shareAfter * 100, 0)}`
      expect(screen.getAllByText(collapsed(expected)).length).toBeGreaterThan(0)
    }

    // Horizon temporel : aujourd’hui / projection avril 2027.
    expect(
      screen.getByText(`Projection active jusqu’au 1er tour (J−${result.projection.daysRemaining}).`),
    ).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Aujourd’hui' }))
    })
    expect(useSettings.getState().projection.enabled).toBe(false)
    expect(screen.getByText(/Photographie actuelle affichée/)).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByRole('radio', { name: 'Projection avril 2027' }))
    })
    expect(useSettings.getState().projection.enabled).toBe(true)

    // Amortissements au clavier (step 10) : la valeur lue sur le thumb pilote le store (échelle /100).
    const meanSlider = screen.getByRole('slider', { name: 'Amortissement des écarts précoces' })
    pressArrow(meanSlider)
    expect(useSettings.getState().projection.meanReversion).toBeCloseTo(ariaValue(meanSlider) / 100, 10)
    expect(useSettings.getState().projection.meanReversion).toBeCloseTo(0.1, 10)
    const trendSlider = screen.getByRole('slider', { name: 'Tendance récente amortie' })
    pressArrow(trendSlider)
    expect(useSettings.getState().projection.dampedTrend).toBeCloseTo(ariaValue(trendSlider) / 100, 10)

    // Curseur de vote utile non fusionné : écrit dans le seul bloc concerné (flèche gauche, le défaut est à 100 %).
    const gaucheSlider = screen.getByRole('slider', {
      name: `Intensité du vote utile : ${BLOC_LABELS.gauche}`,
    })
    pressArrow(gaucheSlider, 'ArrowLeft')
    expect(useSettings.getState().projection.usefulVote.gauche.intensity).toBeCloseTo(
      ariaValue(gaucheSlider) / 100,
      10,
    )

    // « Rétablir la projection » : options par défaut, horizon conservé.
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir la projection' }))
    })
    expect(useSettings.getState().projection).toMatchObject({
      enabled: true,
      meanReversion: 0,
      dampedTrend: 0,
      mergeCenterRight: false,
      usefulVote: { gauche: { intensity: 1, beneficiary: 'auto' } },
    })
  })

  it('en mode « Centre + Droite » fusionné : intensité moyennée, écritures dans les deux blocs, statistique absente si le pôle manque au résultat', () => {
    renderSheet('projection')
    act(() => {
      useSettings.getState().setBlocUsefulVote('centre', { intensity: 0.8 })
      useSettings.getState().setBlocUsefulVote('droite', { intensity: 0.4 })
    })
    act(() => {
      fireEvent.click(screen.getByRole('switch', { name: /Regrouper centre et droite/ }))
    })
    expect(useSettings.getState().projection.mergeCenterRight).toBe(true)

    // Intensité du pôle fusionné = moyenne des deux blocs (0,8 et 0,4 → 60 %).
    const merged = screen.getByRole('slider', { name: 'Intensité du vote utile : Centre + Droite' })
    expect(ariaValue(merged)).toBeCloseTo(60, 10)

    // Le résultat statique (calculé sans fusion) n’a pas de pôle « centre_droite » : pas de statistique.
    const header = screen.getByText('Centre + Droite').parentElement as HTMLElement
    expect(within(header).queryByText(/part du pivot|déjà à/)).toBeNull()

    // Le curseur fusionné écrit dans les DEUX blocs.
    pressArrow(merged)
    const uv = useSettings.getState().projection.usefulVote
    expect(uv.centre.intensity).toBeCloseTo(ariaValue(merged) / 100, 10)
    expect(uv.droite.intensity).toBeCloseTo(ariaValue(merged) / 100, 10)

    // Le pôle fusionné compte plusieurs membres dans les données figées : le select de pivot est rendu
    // (getByRole échoue bruyamment sinon) et écrit dans les DEUX blocs.
    const select = screen.getByRole('combobox', {
      name: 'Candidat pivot du vote utile : Centre + Droite',
    }) as HTMLSelectElement
    const chosen = firstPivotOption(select)
    act(() => {
      fireEvent.change(select, { target: { value: chosen } })
    })
    expect(useSettings.getState().projection.usefulVote.centre.beneficiary).toBe(chosen)
    expect(useSettings.getState().projection.usefulVote.droite.beneficiary).toBe(chosen)
  })

  it('rend le select de pivot d’un bloc à plusieurs candidats et le masque avec un result synthétique à candidat unique', () => {
    // Données figées : la gauche compte plusieurs candidats → select rendu et fonctionnel (branche non fusionnée).
    renderSheet('projection')
    const select = screen.getByRole('combobox', {
      name: `Candidat pivot du vote utile : ${BLOC_LABELS.gauche}`,
    }) as HTMLSelectElement
    const chosen = firstPivotOption(select)
    act(() => {
      fireEvent.change(select, { target: { value: chosen } })
    })
    expect(useSettings.getState().projection.usefulVote.gauche.beneficiary).toBe(chosen)

    // ResultOverride synthétique minimal : un seul candidat au 1er tour → aucun bloc n’a plus d’un membre,
    // donc aucun select de pivot nulle part dans l’onglet.
    cleanup()
    act(() => {
      useSettings.getState().resetAll()
    })
    const solo: SimulationResult = { ...result, firstRound: [result.firstRound[0]!] }
    renderSheet('projection', solo)
    expect(screen.queryAllByRole('combobox')).toHaveLength(0)
  })
})

describe('SettingsSheet : paramètres de second tour (onglet reports)', () => {
  it('borne la plage LFI, règle les nouveaux votants et la fidélité avec retour aux modes par défaut', () => {
    renderSheet('reports')
    const [dLo, dHi] = DEFAULT_LFI_LEFT_TRANSFER_RANGE

    // Plage Monte-Carlo gauche hors LFI : pas de « Rétablir » tant que la plage est celle par défaut.
    expect(screen.queryByRole('button', { name: 'Rétablir' })).toBeNull()
    const low = screen.getByRole('spinbutton', {
      name: 'Borne basse du report gauche hors LFI vers Mélenchon',
    })
    act(() => {
      fireEvent.change(low, { target: { value: '40' } })
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([40, dHi])
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }))
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([dLo, dHi])

    // Bornes inversées : le store trie (saisie au-dessus du max courant).
    act(() => {
      fireEvent.change(low, { target: { value: String(dHi + 5) } })
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([dHi, dHi + 5])
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }))
    })

    // Hors limites : borné à 95 par le store.
    act(() => {
      fireEvent.change(low, { target: { value: '200' } })
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([dHi, 95])
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }))
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([dLo, dHi])

    // Borne haute : même mécanique sur l’autre entrée (valeur médiane de la plage par défaut).
    const mid = Math.round((dLo + dHi) / 2)
    const high = screen.getByRole('spinbutton', {
      name: 'Borne haute du report gauche hors LFI vers Mélenchon',
    })
    act(() => {
      fireEvent.change(high, { target: { value: String(mid) } })
    })
    expect(useSettings.getState().lfiLeftTransferRange).toEqual([dLo, mid])
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Rétablir' }))
    })

    // Mobilisation des non-exprimés au 2nd tour : curseur au clavier (échelle /100).
    const mobilization = screen.getByRole('slider', {
      name: 'Part des non-exprimés du 1er tour mobilisés au 2nd tour',
    })
    pressArrow(mobilization)
    expect(useSettings.getState().abstainerMobilization).toBeCloseTo(ariaValue(mobilization) / 100, 10)

    // Nouveaux votants : mode neutre par défaut, réglage manuel au clavier puis retour au neutre.
    expect(screen.getByText('miroir des exprimés (neutre)')).toBeTruthy()
    const orientation = screen.getByRole('slider', { name: 'Orientation des nouveaux votants face au RN' })
    expect(ariaValue(orientation)).toBeCloseTo(50, 10)
    pressArrow(orientation)
    expect(useSettings.getState().abstainerAntiRnShare).toBeCloseTo(ariaValue(orientation) / 100, 10)
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Revenir au mode neutre (miroir des exprimés)' }))
    })
    expect(useSettings.getState().abstainerAntiRnShare).toBeNull()
    expect(screen.getByText('miroir des exprimés (neutre)')).toBeTruthy()

    // Fidélité : libellé par défaut calculé depuis les données figées, mode uniforme, puis retour.
    const fid = frozenDataDecember.transfers.fidelity.default
    expect(screen.getByText(new RegExp(`symétrique neutre \\(${num(fid.loyal, 2)}`))).toBeTruthy()
    const fidelitySlider = screen.getByRole('slider', { name: 'Fidélité uniforme des finalistes' })
    pressArrow(fidelitySlider)
    expect(useSettings.getState().fidelity).toBeCloseTo(ariaValue(fidelitySlider) / 100, 10)
    expect(screen.getByText(/uniforme à/)).toBeTruthy()
    act(() => {
      fireEvent.click(screen.getByRole('button', { name: 'Revenir à la fidélité par défaut' }))
    })
    expect(useSettings.getState().fidelity).toBeNull()

    // Source déclarée 2027 (ou mélange) : libellé « déclarée 2027 corrigée en logit ».
    const declared = frozenDataDecember.declaredTransfers.fidelity
    act(() => {
      useSettings.getState().setTransferSource('declared2027')
    })
    expect(
      screen.getByText(
        new RegExp(`déclarée 2027 corrigée en logit \\(Le Pen ${declared.byCandidate.lepen?.loyal} %`),
      ),
    ).toBeTruthy()
    act(() => {
      useSettings.getState().setTransferSource('blend')
    })
    expect(screen.getByText(/déclarée 2027 corrigée en logit/)).toBeTruthy()
  })
})

describe('SettingsSheet : reports des petits candidats (onglet reports)', () => {
  it('change la variante d’un petit candidat, revient à la variante par défaut et masque le panneau sans éligible', () => {
    renderSheet('reports')
    const eligible = MINOR_CANDIDATES.filter((c) => result.eligibleMinors.includes(c.id))
    // Préconditions bruitées sur les données figées : un échec franc vaut mieux qu’un saut silencieux.
    expect(eligible.length).toBeGreaterThan(0)
    const found = eligible.find((c) => (c.minor?.transfers.length ?? 0) > 1)
    expect(found).toBeDefined()
    const target = found!
    const minor = target.minor!
    expect(minor.transfers.length).toBeGreaterThan(1)

    expect(screen.getByText(/Électeurs des petits candidats/)).toBeTruthy()
    const fieldset = screen.getByText(target.name).closest('fieldset') as HTMLElement
    const radios = within(fieldset).getAllByRole('radio')
    expect(radios).toHaveLength(minor.transfers.length)
    expect((radios[0] as HTMLInputElement).checked).toBe(true)

    // Choisir la 2e variante : la surcharge est enregistrée dans le store.
    act(() => {
      fireEvent.click(radios[1] as HTMLInputElement)
    })
    expect(useSettings.getState().minorTransfers[target.id]).toBe(minor.transfers[1]!.id)
    expect((radios[1] as HTMLInputElement).checked).toBe(true)

    // Revenir à la 1re variante (par défaut) supprime la surcharge.
    act(() => {
      fireEvent.click(radios[0] as HTMLInputElement)
    })
    expect(useSettings.getState().minorTransfers[target.id]).toBeUndefined()
    expect((radios[0] as HTMLInputElement).checked).toBe(true)

    // ResultOverride synthétique minimal : aucun petit candidat éligible → le panneau ne rend rien.
    cleanup()
    renderSheet('reports', { ...result, eligibleMinors: [] })
    expect(screen.queryByText(/Électeurs des petits candidats/)).toBeNull()
  })
})

// Branches volontairement non couvertes (interactions fragiles en jsdom ou code défensif, sans modifier
// la production) :
// - NumberInput l. 128 : valeur non finie — jsdom assainit les input[type=number] (setNativeValue passe
//   par le setter du prototype) : « 1e999 » devient « » et tombe dans la branche « champ vide », couverte.
//   Idem la virgule décimale (« 55,5 » → « »).
// - NumberInput l. 119 : affichage «  » si value === undefined — aucun appelant ne passe undefined.
// - ProjectionPanel l. 159-160 : repli « ?? 0 » de find(...)?.currentScore — find réussit toujours
//   (membres dérivés de la même liste firstRound).
// - ProjectionPanel l. 278 : « Auto (—) » sans leader — le select ne rend que si members.length > 1,
//   donc autoLeader existe toujours.
// - Radix Slider au pointeur (drag) : setPointerCapture/hasPointerCapture absents de jsdom ; seul le
//   clavier est testé. Radix Tabs sans onTabChange (onTabChange?.() no-op) : chaînage optionnel mineur.
// - AllianceSwitches / RepublicanFrontControls / BetweenRoundsBiasControl dans la feuille : couverts par
//   leurs propres suites (ScenarioBar.integration.test.tsx, AllianceSwitches.integration.test.tsx),
//   non dupliqués ici.
