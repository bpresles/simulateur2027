// Lecture de balisage HTML et RSS : texte d'un titre.

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' }

/** Texte d'un titre HTML ou RSS : entités décodées, section CDATA dépliée, espaces réduits. */
export const text = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, dec?: string, hex?: string, name?: string) =>
      dec || hex ? String.fromCodePoint(dec ? Number(dec) : parseInt(hex!, 16)) : (ENTITIES[name!] ?? m),
    )
    .replace(/\s+/g, ' ')
    .trim()
