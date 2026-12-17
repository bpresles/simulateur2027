import { computeP3Report, serializeP3AuditJson } from '../../domain/validation/secondRoundP3'
import type { P3AuditJson, P3Report } from '../../domain/validation/secondRoundP3'
import type { EvaluationDataProvider } from './ports'

/** Écriture de l'audit P3 (second-round-p3-audit.json). */
export interface P3AuditWriter {
  write(audit: P3AuditJson): Promise<void>
}

export interface EvaluateP3Options {
  data: EvaluationDataProvider
  auditWriter?: P3AuditWriter
}

/** P3 : décomposition de variance du 2nd tour, double emploi, calage conditionnel de σ_η ; audit écrit à la demande. */
export class EvaluateP3 {
  constructor(private readonly options: EvaluateP3Options) {}

  async execute({ write }: { write?: { generatedOn: string } } = {}): Promise<P3Report> {
    const report = computeP3Report(this.options.data.simulationData(), this.options.data.secondRoundReferenceMatrices())
    if (write && this.options.auditWriter) {
      await this.options.auditWriter.write(serializeP3AuditJson(report, write.generatedOn))
    }
    return report
  }
}
