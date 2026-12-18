import { beforeEach, describe, expect, it, vi } from 'vitest'
import { newVoterRates } from '../../domain/simulation/newVoters'
import type { NewVoterRates } from '../../domain/simulation/newVoters'
import { computeBacktest } from '../../domain/validation/backtest'
import type { BacktestReport } from '../../domain/validation/backtest'
import type { Poll, SimulationData } from '../../domain/shared/types'
import { opaque } from '../../test/mocks/opaque'
import { GetHistoricalValidation } from './GetHistoricalValidation'

vi.mock('../../domain/simulation/newVoters', () => ({ newVoterRates: vi.fn() }))
vi.mock('../../domain/validation/backtest', () => ({ computeBacktest: vi.fn() }))

describe('GetHistoricalValidation', () => {
  beforeEach(() => vi.clearAllMocks())

  it('renvoie le backtest sur les sondages et les taux de nouveaux votants', () => {
    const polls = [opaque<Poll>('poll')]
    const data = { polls } as unknown as SimulationData
    const backtest = opaque<BacktestReport>('backtest')
    const rates = opaque<NewVoterRates>('rates')
    vi.mocked(computeBacktest).mockReturnValue(backtest)
    vi.mocked(newVoterRates).mockReturnValue(rates)
    const provider = { simulationData: vi.fn(() => data) }

    expect(new GetHistoricalValidation({ data: provider }).execute()).toEqual({ backtest, newVoterRates: rates })
    expect(provider.simulationData).toHaveBeenCalledTimes(1)
    expect(computeBacktest).toHaveBeenCalledWith(data, polls)
    expect(newVoterRates).toHaveBeenCalledWith(data)
  })
})
