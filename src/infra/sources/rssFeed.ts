// Flux RSS des publications d'un institut.
import type { FeedItem } from '../../domain/sync/links'
import { text } from './markup'

/** Publications d'un flux RSS, avec leur jour de publication. */
export function parseFeed(xml: string): FeedItem[] {
  return [...xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/g)].flatMap(([, item]) => {
    const tag = (name: string) => text(item!.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`))?.[1] ?? '')
    const time = Date.parse(tag('pubDate'))
    const url = tag('link')
    return url && !Number.isNaN(time)
      ? [{ title: tag('title'), url, date: new Date(time).toISOString().slice(0, 10) }]
      : []
  })
}
