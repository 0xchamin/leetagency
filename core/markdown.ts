/**
 * Minimal markdown readers shared by the rubric parser and the drill builder.
 *
 * Both need to pull a named section out of a hand-written document, and both
 * need to read the loose `- **id** — text` list convention the rubric already
 * uses. Keeping one implementation means a fix to either reaches both.
 */

/**
 * Body of a `## Heading` section, up to the next `## ` or end of document.
 *
 * Split explicitly rather than by regex. The regex version used `\z` as an
 * end-of-input anchor — which JavaScript does not have; it matches a literal
 * "z" — so any section that happened to be LAST in the file came back empty.
 * That failed silently and only showed up because a synthetic rubric ordered
 * its sections differently from the real one.
 */
export function section(markdown: string, heading: string): string {
  const want = heading.toLowerCase()
  const lines = markdown.split(/\r?\n/)
  const body: string[] = []
  let capturing = false

  for (const line of lines) {
    const h = /^##(?!#)\s+(.+?)\s*$/.exec(line)
    if (h) {
      if (capturing) break            // next section — done
      capturing = h[1]!.toLowerCase() === want
      continue
    }
    if (capturing) body.push(line)
  }

  return body.join('\n').trim()
}

/**
 * Split a bullet list into one block per item.
 *
 * Items wrap across lines — decoy_3's title in scenario 1 spans two — so a
 * line-oriented parse loses half of them. Splitting on the bullet marker and
 * keeping everything until the next one is the only thing that survives an
 * author reflowing a paragraph.
 */
export function bulletBlocks(body: string, marker: RegExp): string[] {
  const re = new RegExp(`^[ \\t]*-[ \\t]+(?=${marker.source})`, 'gm')
  return body
    .split(re)
    .map((b) => b.trim())
    .filter((b) => b.length > 0 && marker.test(b))
}

/** Collapse wrapped prose to a single line. Rubrics are hand-wrapped. */
export function unwrap(s: string): string {
  return s.replace(/\s+/g, ' ').trim()
}

/** Strip matched surrounding quotes, including the typographic pairs. */
export function unquote(s: string): string {
  return s.trim().replace(/^["'“”‘’]+|["'“”‘’]+$/g, '').trim()
}
