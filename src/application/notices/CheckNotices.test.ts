import { beforeEach, describe, expect, it, vi } from 'vitest'
import { choiceUncertaintyKey } from '../../domain/choiceUncertainty/attach'
import type { ChoiceUncertaintyData, DeclaredTransfersData, Poll, PollsData, SecondRoundPoll } from '../../domain/shared/types'
import { declaredTransfersAgeDays } from '../../domain/sync/freshness'
import { addSecondRoundNotices } from '../../domain/sync/links'
import type { NoticeEntry } from '../../domain/sync/links'
import { groupMissingByWave, preferredSource } from '../../domain/sync/noticeCheck'
import type { MissingNoIntentionWave } from '../../domain/sync/noticeCheck'
import { opaque } from '../../test/mocks/opaque'
import { CheckNotices } from './CheckNotices'
import type { NoticeCheckStore, NoticeIndexSource } from './CheckNotices'

vi.mock('../../domain/choiceUncertainty/attach', () => ({ choiceUncertaintyKey: vi.fn() }))
vi.mock('../../domain/sync/freshness', () => ({ DECLARED_STALE_DAYS: 45, declaredTransfersAgeDays: vi.fn() }))
vi.mock('../../domain/sync/links', () => ({ addSecondRoundNotices: vi.fn() }))
vi.mock('../../domain/sync/noticeCheck', () => ({ groupMissingByWave: vi.fn(), preferredSource: vi.fn() }))

const poll = (institute: string, end: string) => ({ institute, fieldwork: { end } }) as unknown as Poll
const duel = (noIntention: boolean) => ({ noIntention: noIntention ? 4 : undefined }) as unknown as SecondRoundPoll

describe('CheckNotices', () => {
  const polls = [poll('Ifop', '2026-12-01'), poll('Elabe', '2026-12-05')]
  const secondRoundPolls = [opaque<SecondRoundPoll>('raw')]
  const notices = [opaque<NoticeEntry>('notice')]
  const waves = [opaque<MissingNoIntentionWave>('wave')]
  let store: NoticeCheckStore
  let source: NoticeIndexSource
  let declared: DeclaredTransfersData

  beforeEach(() => {
    vi.clearAllMocks()
    declared = { updatedAt: '2026-10-01' } as DeclaredTransfersData
    store = {
      readPolls: vi.fn(async () => ({ polls, secondRoundPolls }) as unknown as PollsData),
      readChoiceUncertainty: vi.fn(
        async () => ({ entries: [{ institute: 'Ifop', fieldworkEnd: '2026-12-01' }] }) as unknown as ChoiceUncertaintyData,
      ),
      readDeclaredTransfers: vi.fn(async () => declared),
    }
    source = { fetchNotices: vi.fn(async () => notices) }
    vi.mocked(choiceUncertaintyKey).mockImplementation((e) => `${e.institute}|${'fieldworkEnd' in e ? e.fieldworkEnd : ''}`)
    vi.mocked(addSecondRoundNotices).mockReturnValue([duel(true), duel(false), duel(false)])
    vi.mocked(groupMissingByWave).mockReturnValue(waves)
    vi.mocked(preferredSource).mockReturnValue({ kind: 'synthese', url: 'https://x' } as never)
    vi.mocked(declaredTransfersAgeDays).mockReturnValue(30)
  })

  it('en ligne : compte les duels, les saisies d\'incertitude et la fraîcheur des reports', async () => {
    const report = await new CheckNotices({ store, notices: source }).execute({ today: '2026-11-01', offline: false })

    expect(report).toEqual({
      warnings: [],
      secondRound: { followed: 3, withNoIntention: 1, missing: 2, missingWaves: waves },
      declaredTransfers: { updatedAt: '2026-10-01', ageDays: 30, stale: false },
      firstRound: {
        followed: 2,
        withUncertainty: 1,
        withoutUncertainty: [{ poll: polls[1], link: { kind: 'synthese', url: 'https://x' } }],
      },
    })
    expect(source.fetchNotices).toHaveBeenCalledTimes(1)
    expect(addSecondRoundNotices).toHaveBeenCalledWith(secondRoundPolls, polls, notices)
    expect(groupMissingByWave).toHaveBeenCalledWith([duel(false), duel(false)])
    expect(preferredSource).toHaveBeenCalledTimes(1)
    expect(preferredSource).toHaveBeenCalledWith(polls[1])
    expect(declaredTransfersAgeDays).toHaveBeenCalledWith('2026-10-01', '2026-11-01')
  })

  it('hors ligne : ne contacte pas la Commission', async () => {
    await new CheckNotices({ store, notices: source }).execute({ today: '2026-11-01', offline: true })

    expect(source.fetchNotices).not.toHaveBeenCalled()
    expect(addSecondRoundNotices).toHaveBeenCalledWith(secondRoundPolls, polls, [])
  })

  it.each([
    ['une Error', new Error('timeout'), 'timeout'],
    ['une valeur quelconque', 'panne', 'panne'],
  ])('Commission injoignable (%s) : avertit et poursuit sans notices', async (_label, failure, text) => {
    vi.mocked(source.fetchNotices).mockRejectedValue(failure)

    const report = await new CheckNotices({ store, notices: source }).execute({ today: '2026-11-01', offline: false })

    expect(report.warnings).toEqual([`Commission des sondages injoignable (${text}), mode local.`])
    expect(addSecondRoundNotices).toHaveBeenCalledWith(secondRoundPolls, polls, [])
  })

  it.each([
    [45, false],
    [46, true],
  ])('reports déclarés âgés de %i jours : périmés = %s', async (age, stale) => {
    vi.mocked(declaredTransfersAgeDays).mockReturnValue(age)

    const report = await new CheckNotices({ store, notices: source }).execute({ today: '2026-11-01', offline: true })

    expect(report.declaredTransfers).toEqual({ updatedAt: '2026-10-01', ageDays: age, stale })
  })

  it('sans date de mise à jour des reports déclarés : pas de fraîcheur', async () => {
    declared = {} as DeclaredTransfersData

    const report = await new CheckNotices({ store, notices: source }).execute({ today: '2026-11-01', offline: true })

    expect(report.declaredTransfers).toBeUndefined()
    expect(declaredTransfersAgeDays).not.toHaveBeenCalled()
  })
})
