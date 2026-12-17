// Fichiers JSON de src/data/ lus et écrits par les scripts (synchronisation, contrôle des notices).
import { readFile, writeFile } from 'node:fs/promises'
import type { NoticeCheckStore } from '../../../application/notices/CheckNotices'
import type { SyncDataStore } from '../../../application/sync/ports'

export function createJsonDataFiles(dir: URL = new URL('../../../data/', import.meta.url)): SyncDataStore & NoticeCheckStore {
  const file = (name: string) => new URL(name, dir)
  const read = async <T>(name: string) => JSON.parse(await readFile(file(name), 'utf8')) as T
  const write = (name: string, data: unknown) => writeFile(file(name), `${JSON.stringify(data, null, 2)}\n`)
  return {
    readPolls: () => read('polls-2027.json'),
    readPollHistory: () => read('polls-history-2027.json'),
    readChoiceUncertainty: () => read('choice-uncertainty-2027.json'),
    readDeclaredTransfers: () => read('transfers-2027-declared.json'),
    writePolls: (data) => write('polls-2027.json', data),
    writePollHistory: (data) => write('polls-history-2027.json', data),
    writeChoiceUncertainty: (data) => write('choice-uncertainty-2027.json', data),
  }
}
