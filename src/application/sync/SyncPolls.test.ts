import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ExtractionOutcome } from '../../domain/choiceUncertainty/extraction'
import type {
  ChoiceUncertaintyData,
  DeclaredTransfersData,
  Poll,
  PollHistoryData,
  PollsData,
} from '../../domain/shared/types'
import { SyncAbortedError } from '../../domain/sync/errors'
import { declaredTransfersAgeDays } from '../../domain/sync/freshness'
import {
  appendChoiceUncertainty,
  choiceUncertaintyToExtract,
  detectChoiceUncertaintyToEnter,
  mergePollHistory,
  syncPolls,
  wavesWithoutChoiceUncertainty,
} from '../../domain/sync/syncPolls'
import type { SyncReport } from '../../domain/sync/syncPolls'
import { opaque } from '../../test/mocks/opaque'
import { SyncPolls } from './SyncPolls'
import type { SyncPollsOptions } from './SyncPolls'
import type { PollPageSource } from './ports'

vi.mock('../../domain/choiceUncertainty/extraction', () => ({ waveLabel: (p: { institute: string }) => `vague ${p.institute}` }))
vi.mock('../../domain/polls/identity', () => ({ canonicalInstitute: (s: string) => s.toUpperCase() }))
vi.mock('../../domain/sync/freshness', () => ({ DECLARED_STALE_DAYS: 45, declaredTransfersAgeDays: vi.fn() }))
vi.mock('../../domain/sync/syncPolls', () => ({
  appendChoiceUncertainty: vi.fn(),
  choiceUncertaintyToExtract: vi.fn(),
  detectChoiceUncertaintyToEnter: vi.fn(),
  mergePollHistory: vi.fn(),
  syncPolls: vi.fn(),
  wavesWithoutChoiceUncertainty: vi.fn(),
}))

const TODAY = '2026-12-18'
const readPage = opaque<Awaited<ReturnType<PollPageSource['fetch']>>>('readPage')
const links = opaque<never>('links')
const currentPolls = opaque<PollsData>('currentPolls')
const currentHistory = opaque<PollHistoryData>('currentHistory')
const target = { institute: 'Ifop' } as unknown as Poll
const newPolls = {
  polls: [target],
  candidates: [{ id: 'a', name: 'A' }],
  otherCandidates: [{ id: 'b', name: 'B' }],
} as unknown as PollsData
const nextHistory = opaque<PollHistoryData>('nextHistory')
const currentCu = { entries: [{ institute: 'Elabe' }] } as unknown as ChoiceUncertaintyData
const appendedCu = opaque<ChoiceUncertaintyData>('appendedCu')

const makeReport = (changed: boolean) =>
  ({ changed, history: ['h'], added: ['a1'], replaced: ['r1'], choiceUncertaintyToEnter: [] }) as unknown as SyncReport

describe('SyncPolls', () => {
  let options: SyncPollsOptions
  let report: SyncReport
  let outcomeExtraction: ExtractionOutcome

  const run = () => new SyncPolls(options).execute({ today: TODAY })

  beforeEach(() => {
    vi.clearAllMocks()
    report = makeReport(false)
    outcomeExtraction = { entries: [], warnings: [] }
    options = {
      pollPage: { fetch: vi.fn(async () => readPage) },
      publications: { fetchLinkSources: vi.fn(async () => ({ links, warnings: ['flux Ifop injoignable'] })) },
      store: {
        readPolls: vi.fn(async () => currentPolls),
        readPollHistory: vi.fn(async () => currentHistory),
        readChoiceUncertainty: vi.fn(async () => currentCu),
        readDeclaredTransfers: vi.fn(async () => ({ updatedAt: '2026-12-01' }) as DeclaredTransfersData),
        writePolls: vi.fn(async () => undefined),
        writePollHistory: vi.fn(async () => undefined),
        writeChoiceUncertainty: vi.fn(async () => undefined),
      },
      validator: { validate: vi.fn() },
      extraction: { execute: vi.fn(async () => outcomeExtraction) },
    }
    vi.mocked(syncPolls).mockImplementation(() => ({ data: newPolls, report }))
    vi.mocked(mergePollHistory).mockReturnValue({ data: nextHistory, changed: false })
    vi.mocked(choiceUncertaintyToExtract).mockReturnValue([target])
    vi.mocked(appendChoiceUncertainty).mockReturnValue({ data: appendedCu, added: [] } as never)
    vi.mocked(detectChoiceUncertaintyToEnter).mockReturnValue([])
    vi.mocked(wavesWithoutChoiceUncertainty).mockReturnValue([])
    vi.mocked(declaredTransfersAgeDays).mockReturnValue(10)
  })

  it('rien ne change : lit, valide avant et après, n\'écrit aucun fichier', async () => {
    const outcome = await run()

    expect(outcome).toEqual({
      data: newPolls,
      report,
      history: nextHistory,
      historyChanged: false,
      choiceUncertainty: currentCu,
      choiceUncertaintyChanged: false,
      anyChanged: false,
      extractedLabels: [],
      extractionFailures: new Map(),
      extractionWarnings: [],
      choiceUncertaintyPending: false,
      warnings: ['flux Ifop injoignable'],
    })
    expect(options.pollPage.fetch).toHaveBeenCalledTimes(1)
    expect(options.publications.fetchLinkSources).toHaveBeenCalledTimes(1)
    expect(options.validator.validate).toHaveBeenCalledTimes(2)
    expect(options.validator.validate).toHaveBeenNthCalledWith(1, {
      polls: currentPolls,
      choiceUncertainty: currentCu,
      pollHistory: currentHistory,
    })
    expect(options.validator.validate).toHaveBeenNthCalledWith(2, {
      polls: newPolls,
      choiceUncertainty: currentCu,
      pollHistory: nextHistory,
    })
    expect(syncPolls).toHaveBeenCalledWith(currentPolls, readPage, TODAY, links, currentCu.entries)
    expect(mergePollHistory).toHaveBeenCalledWith(currentHistory, report.history)
    expect(options.store.writePolls).not.toHaveBeenCalled()
    expect(options.store.writePollHistory).not.toHaveBeenCalled()
    expect(options.store.writeChoiceUncertainty).not.toHaveBeenCalled()
  })

  it('page non reconnue : lève SyncAbortedError avant toute extraction ou écriture', async () => {
    vi.mocked(syncPolls).mockReturnValue(undefined as never)

    await expect(run()).rejects.toThrow(SyncAbortedError)
    expect(options.extraction.execute).not.toHaveBeenCalled()
    expect(options.store.writePolls).not.toHaveBeenCalled()
    expect(options.validator.validate).toHaveBeenCalledTimes(1)
  })

  it('données actuelles invalides : l\'erreur de validation est propagée sans écriture', async () => {
    vi.mocked(options.validator.validate).mockImplementationOnce(() => {
      throw new Error('Données invalides : x')
    })

    await expect(run()).rejects.toThrow('Données invalides : x')
    expect(syncPolls).not.toHaveBeenCalled()
  })

  it('sondages et historique modifiés : écrit ces deux fichiers seulement', async () => {
    report = makeReport(true)
    vi.mocked(mergePollHistory).mockReturnValue({ data: nextHistory, changed: true })

    const outcome = await run()

    expect(outcome.anyChanged).toBe(true)
    expect(options.store.writePolls).toHaveBeenCalledTimes(1)
    expect(options.store.writePolls).toHaveBeenCalledWith(newPolls)
    expect(options.store.writePollHistory).toHaveBeenCalledWith(nextHistory)
    expect(options.store.writeChoiceUncertainty).not.toHaveBeenCalled()
  })

  it('extraction réussie : saisie ajoutée, validée, écrite, libellée', async () => {
    outcomeExtraction = { entries: [{ institute: 'ifop' } as never], warnings: [] }
    vi.mocked(appendChoiceUncertainty).mockReturnValue({ data: appendedCu, added: [{ institute: 'ifop' }] } as never)

    const outcome = await run()

    expect(options.extraction.execute).toHaveBeenCalledWith({
      waves: [target],
      candidates: [
        { id: 'a', name: 'A' },
        { id: 'b', name: 'B' },
      ],
    })
    expect(choiceUncertaintyToExtract).toHaveBeenCalledWith(newPolls.polls, currentCu.entries)
    expect(appendChoiceUncertainty).toHaveBeenCalledWith(currentCu, outcomeExtraction.entries)
    expect(options.validator.validate).toHaveBeenCalledWith({
      polls: newPolls,
      choiceUncertainty: appendedCu,
      pollHistory: nextHistory,
    })
    expect(outcome).toMatchObject({
      choiceUncertainty: appendedCu,
      choiceUncertaintyChanged: true,
      extractedLabels: ['vague Ifop'],
      anyChanged: true,
    })
    expect(options.store.writeChoiceUncertainty).toHaveBeenCalledTimes(1)
    expect(options.store.writeChoiceUncertainty).toHaveBeenCalledWith(appendedCu)
  })

  it('saisie extraite invalide : écartée avec la première ligne de l\'erreur, rien n\'est écrit', async () => {
    outcomeExtraction = { entries: [{ institute: 'ifop' } as never], warnings: [] }
    vi.mocked(appendChoiceUncertainty).mockReturnValue({ data: appendedCu, added: [{ institute: 'ifop' }] } as never)
    vi.mocked(options.validator.validate)
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw new Error('ligne 1\nligne 2')
      })

    const outcome = await run()

    expect(outcome.choiceUncertainty).toBe(currentCu)
    expect(outcome.choiceUncertaintyChanged).toBe(false)
    expect(outcome.extractionWarnings).toEqual(['Incertitude du choix extraite mais invalide, écartée : ligne 1'])
    expect(options.store.writeChoiceUncertainty).not.toHaveBeenCalled()
  })

  it('saisie extraite invalide, erreur non standard : texte brut dans l\'avertissement', async () => {
    vi.mocked(appendChoiceUncertainty).mockReturnValue({ data: appendedCu, added: [{ institute: 'ifop' }] } as never)
    vi.mocked(options.validator.validate)
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw 'refusée'
      })

    const outcome = await run()

    expect(outcome.extractionWarnings).toEqual(['Incertitude du choix extraite mais invalide, écartée : refusée'])
  })

  it('avertissements d\'extraction : consignés par institut, sans bloquer', async () => {
    outcomeExtraction = { entries: [], warnings: [{ institute: 'IFOP', label: 'Ifop (1-2 déc.)', reason: 'rapport introuvable' }] }

    const outcome = await run()

    expect(outcome.extractionFailures).toEqual(new Map([['IFOP', 'rapport introuvable']]))
    expect(outcome.extractionWarnings).toEqual(['Incertitude du choix non extraite pour Ifop (1-2 déc.) : rapport introuvable'])
    expect(appendChoiceUncertainty).toHaveBeenCalledWith(currentCu, [])
    expect(outcome.choiceUncertaintyChanged).toBe(false)
  })

  it.each([
    ['une Error', new Error('réseau coupé'), 'réseau coupé'],
    ['une valeur quelconque', 'boum', 'boum'],
  ])('extraction qui lève (%s) : jamais bloquant, avertissement', async (_label, failure, text) => {
    vi.mocked(options.extraction.execute).mockRejectedValue(failure)

    const outcome = await run()

    expect(outcome.extractionWarnings).toEqual([`Extraction de l’incertitude du choix interrompue : ${text}`])
    expect(outcome.choiceUncertainty).toBe(currentCu)
    expect(options.store.writeChoiceUncertainty).not.toHaveBeenCalled()
  })

  it('alerte de saisie : calculée sur les vagues ajoutées ou remplacées et les saisies finales', async () => {
    const toEnter = [opaque<never>('toEnter')]
    vi.mocked(detectChoiceUncertaintyToEnter).mockReturnValue(toEnter)
    vi.mocked(wavesWithoutChoiceUncertainty).mockReturnValue([target])

    const outcome = await run()

    expect(detectChoiceUncertaintyToEnter).toHaveBeenCalledWith(newPolls.polls, ['a1', 'r1'], currentCu.entries)
    expect(wavesWithoutChoiceUncertainty).toHaveBeenCalledWith(newPolls.polls, currentCu.entries)
    expect(outcome.report.choiceUncertaintyToEnter).toBe(toEnter)
    expect(outcome.choiceUncertaintyPending).toBe(true)
  })

  it.each([
    ['au seuil (45 j)', 45, '2026-11-01', false],
    ['au-delà du seuil (46 j)', 46, '2026-11-01', true],
    ['sans date de mise à jour', 99, undefined, false],
  ])('reports déclarés %s : avertissement = %s', async (_label, age, updatedAt, warns) => {
    vi.mocked(options.store.readDeclaredTransfers).mockResolvedValue({ updatedAt } as DeclaredTransfersData)
    vi.mocked(declaredTransfersAgeDays).mockReturnValue(age)

    const outcome = await run()

    expect(outcome.warnings).toEqual([
      'flux Ifop injoignable',
      ...(warns
        ? [
            `Reports déclarés 2027 (src/data/transfers-2027-declared.json) mis à jour il y a ${age} j (${updatedAt}) : vérifier si de nouvelles matrices Harris/Ipsos/Ifop ont été publiées`,
          ]
        : []),
    ])
    expect(declaredTransfersAgeDays).toHaveBeenCalledTimes(updatedAt ? 1 : 0)
  })

  it('validation finale en échec : aucune écriture', async () => {
    report = makeReport(true)
    vi.mocked(options.validator.validate)
      .mockImplementationOnce(() => undefined)
      .mockImplementationOnce(() => {
        throw new Error('Données invalides : y')
      })

    await expect(run()).rejects.toThrow('Données invalides : y')
    expect(options.store.writePolls).not.toHaveBeenCalled()
  })
})
