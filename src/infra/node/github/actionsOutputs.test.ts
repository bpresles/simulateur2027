import { appendFile, writeFile } from 'node:fs/promises'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { appendOutput, appendSummary, writeIfConfigured } from './actionsOutputs'

vi.mock('node:fs/promises', () => ({ appendFile: vi.fn(), writeFile: vi.fn() }))

describe('actionsOutputs', () => {
  beforeEach(() => vi.clearAllMocks())
  afterEach(() => vi.unstubAllEnvs())

  it.each([
    ['chaîne', 'valeur', 'changed=valeur\n'],
    ['booléen', true, 'changed=true\n'],
  ])('appendOutput ajoute name=value (%s) à GITHUB_OUTPUT', async (_label, value, line) => {
    vi.stubEnv('GITHUB_OUTPUT', '/out')

    await appendOutput('changed', value)

    expect(appendFile).toHaveBeenCalledTimes(1)
    expect(appendFile).toHaveBeenCalledWith('/out', line)
  })

  it('appendSummary ajoute le Markdown à GITHUB_STEP_SUMMARY', async () => {
    vi.stubEnv('GITHUB_STEP_SUMMARY', '/sum')

    await appendSummary('## Titre\n')

    expect(appendFile).toHaveBeenCalledWith('/sum', '## Titre\n')
  })

  it('writeIfConfigured écrit le corps suivi d\'un retour à la ligne dans le fichier désigné', async () => {
    vi.stubEnv('ALERT_FILE', '/alert')

    await writeIfConfigured('ALERT_FILE', 'corps')

    expect(writeFile).toHaveBeenCalledTimes(1)
    expect(writeFile).toHaveBeenCalledWith('/alert', 'corps\n')
  })

  it('sans variable d\'environnement : n\'écrit rien', async () => {
    vi.stubEnv('GITHUB_OUTPUT', '')
    vi.stubEnv('GITHUB_STEP_SUMMARY', '')
    vi.stubEnv('ALERT_FILE', '')

    await appendOutput('a', 'b')
    await appendSummary('x')
    await writeIfConfigured('ALERT_FILE', 'y')

    expect(appendFile).not.toHaveBeenCalled()
    expect(writeFile).not.toHaveBeenCalled()
  })
})
