import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ChoiceUncertaintyData, PollHistoryData, PollsData } from '../../domain/shared/types'
import { parseHistoricalData } from './parsers'
import { staticDataValidator } from './staticDataValidator'

vi.mock('./parsers', () => ({ parseHistoricalData: vi.fn() }))

describe('staticDataValidator', () => {
  beforeEach(() => vi.clearAllMocks())

  const input = {
    polls: { p: 1 } as unknown as PollsData,
    choiceUncertainty: { c: 1 } as unknown as ChoiceUncertaintyData,
    pollHistory: { h: 1 } as unknown as PollHistoryData,
  }

  it('délègue à parseHistoricalData avec les données reçues et les JSON de référence embarqués', () => {
    staticDataValidator.validate(input)

    expect(parseHistoricalData).toHaveBeenCalledTimes(1)
    const arg = vi.mocked(parseHistoricalData).mock.calls[0]![0] as unknown as Record<string, unknown>
    expect(arg.polls).toBe(input.polls)
    expect(arg.choiceUncertainty).toBe(input.choiceUncertainty)
    expect(arg.pollHistory).toBe(input.pollHistory)
    expect(Object.keys(arg).sort()).toEqual(
      [
        'campaignPolls2017',
        'campaignPolls2022',
        'choiceUncertainty',
        'declaredTransfers',
        'pollHistory',
        'polls',
        'reference2012',
        'reference2017',
        'reference2022',
        'secondRoundDropout',
        'secondRoundPollBias',
        'transfers',
      ].sort(),
    )
  })

  it('laisse remonter l\'erreur de validation', () => {
    vi.mocked(parseHistoricalData).mockImplementation(() => {
      throw new Error('Données invalides : x')
    })

    expect(() => staticDataValidator.validate(input)).toThrow('Données invalides : x')
  })
})
