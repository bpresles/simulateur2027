import { vi } from 'vitest'
import type { EvaluationDataProvider } from '../../application/evaluation/ports'
import type { SimulationDataProvider } from '../../application/simulation/ports'
import type { SecondRoundReferenceMatricesData, SimulationData } from '../../domain/shared/types'
import { opaque } from './opaque'

export const simulationDataMock = opaque<SimulationData>('simulationData')
export const referenceMatricesMock = opaque<SecondRoundReferenceMatricesData>('referenceMatrices')

export const mockSimulationDataProvider = (): SimulationDataProvider => ({
  simulationData: vi.fn(() => simulationDataMock),
})

export const mockEvaluationDataProvider = (): EvaluationDataProvider => ({
  simulationData: vi.fn(() => simulationDataMock),
  secondRoundReferenceMatrices: vi.fn(() => referenceMatricesMock),
})
