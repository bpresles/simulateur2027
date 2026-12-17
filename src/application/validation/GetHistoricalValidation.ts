import { newVoterRates } from '../../domain/simulation/newVoters'
import type { NewVoterRates } from '../../domain/simulation/newVoters'
import { computeBacktest } from '../../domain/validation/backtest'
import type { BacktestReport } from '../../domain/validation/backtest'
import type { SimulationDataProvider } from '../simulation/ports'

export interface GetHistoricalValidationOptions {
  data: SimulationDataProvider
}

export interface HistoricalValidation {
  backtest: BacktestReport
  newVoterRates: NewVoterRates
}

/** Validation historique (2017, 2022 et agrégats 2024) et taux de référence des nouveaux votants : indépendants des réglages. */
export class GetHistoricalValidation {
  constructor(private readonly options: GetHistoricalValidationOptions) {}

  execute(): HistoricalValidation {
    const data = this.options.data.simulationData()
    return {
      backtest: computeBacktest(data, data.polls),
      newVoterRates: newVoterRates(data),
    }
  }
}
