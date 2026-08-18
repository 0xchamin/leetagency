import { appendFile, mkdir, readFile, writeFile, rename, readdir } from 'node:fs/promises'
import { join } from 'node:path'
import { newId } from './ids'
import {
  AttemptSchema, EventSchema, UsageSchema,
  type Attempt, type Event, type UsageRecord,
} from './schema'

export const STATE_DIR_NAME = '.leetagency'

export interface CorruptLine {
  file: string
  lineNumber: number
  reason: string
}

/**
 * On-disk state. See specs/state.md.
 *
 * Two different durability strategies, deliberately:
 *
 *  - events.ndjson / usage.ndjson are APPEND-ONLY and never rewritten. They are
 *    the episodic substrate (ADR 0006). Appends use O_APPEND, which the OS
 *    serialises, so the CLI and the web app writing concurrently interleave
 *    whole lines rather than corrupting each other.
 *
 *  - attempts/<id>.json is mutable, so it is written atomically via
 *    write-temp-then-rename. A crash mid-write leaves the previous version
 *    intact rather than a truncated file.
 */
export class Store {
  readonly dir: string

  constructor(root: string = process.cwd()) {
    this.dir = join(root, STATE_DIR_NAME)
  }

  private get eventsFile() { return join(this.dir, 'events.ndjson') }
  private get usageFile() { return join(this.dir, 'usage.ndjson') }
  private get attemptsDir() { return join(this.dir, 'attempts') }

  async init(): Promise<void> {
    await mkdir(this.attemptsDir, { recursive: true })
  }

  // ---- append-only logs -------------------------------------------------

  async appendEvent(
    input: { attemptId: string; scenario: string; type: string; data?: Record<string, unknown> },
  ): Promise<Event> {
    await this.init()
    const event: Event = {
      id: newId('evt'),
      ts: new Date().toISOString(),
      attemptId: input.attemptId,
      scenario: input.scenario,
      type: input.type,
      data: input.data ?? {},
    }
    await appendFile(this.eventsFile, JSON.stringify(event) + '\n', 'utf8')
    return event
  }

  async appendUsage(record: Omit<UsageRecord, 'ts'> & { ts?: string }): Promise<UsageRecord> {
    await this.init()
    const parsed = UsageSchema.parse({ ...record, ts: record.ts ?? new Date().toISOString() })
    await appendFile(this.usageFile, JSON.stringify(parsed) + '\n', 'utf8')
    return parsed
  }

  async readEvents(): Promise<{ events: Event[]; corrupt: CorruptLine[] }> {
    const { items, corrupt } = await this.readNdjson(this.eventsFile, EventSchema)
    return { events: items, corrupt }
  }

  async readUsage(): Promise<{ usage: UsageRecord[]; corrupt: CorruptLine[] }> {
    const { items, corrupt } = await this.readNdjson(this.usageFile, UsageSchema)
    return { usage: items, corrupt }
  }

  /**
   * A corrupt or unrecognised line is skipped and reported, never thrown.
   * Losing one line must not make the whole history unreadable — that would
   * defeat the point of an append-only log.
   */
  private async readNdjson<T>(
    file: string,
    schema: { safeParse: (v: unknown) => { success: boolean; data?: T } },
  ): Promise<{ items: T[]; corrupt: CorruptLine[] }> {
    let raw: string
    try {
      raw = await readFile(file, 'utf8')
    } catch {
      return { items: [], corrupt: [] }
    }

    const items: T[] = []
    const corrupt: CorruptLine[] = []
    const lines = raw.split('\n')

    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]!.trim()
      if (!line) continue
      let json: unknown
      try {
        json = JSON.parse(line)
      } catch {
        corrupt.push({ file, lineNumber: i + 1, reason: 'invalid JSON' })
        continue
      }
      const parsed = schema.safeParse(json)
      if (parsed.success && parsed.data !== undefined) items.push(parsed.data)
      else corrupt.push({ file, lineNumber: i + 1, reason: 'failed schema validation' })
    }
    return { items, corrupt }
  }

  // ---- attempts (mutable) ----------------------------------------------

  async createAttempt(scenario: string, practiceDir: string): Promise<Attempt> {
    const attempt = AttemptSchema.parse({
      id: newId('att'),
      scenario,
      startedAt: new Date().toISOString(),
      practiceDir,
    })
    await this.saveAttempt(attempt)
    return attempt
  }

  async saveAttempt(attempt: Attempt): Promise<void> {
    await this.init()
    const target = join(this.attemptsDir, `${attempt.id}.json`)
    const tmp = `${target}.tmp`
    await writeFile(tmp, JSON.stringify(attempt, null, 2) + '\n', 'utf8')
    await rename(tmp, target) // atomic on the same filesystem
  }

  async loadAttempt(id: string): Promise<Attempt | null> {
    try {
      const raw = await readFile(join(this.attemptsDir, `${id}.json`), 'utf8')
      const parsed = AttemptSchema.safeParse(JSON.parse(raw))
      return parsed.success ? parsed.data : null
    } catch {
      return null
    }
  }

  async listAttempts(): Promise<Attempt[]> {
    let names: string[]
    try {
      names = await readdir(this.attemptsDir)
    } catch {
      return []
    }
    const out: Attempt[] = []
    for (const n of names.filter((n) => n.endsWith('.json'))) {
      const a = await this.loadAttempt(n.replace(/\.json$/, ''))
      if (a) out.push(a)
    }
    // IDs are time-sortable, so this is chronological.
    return out.sort((a, b) => a.id.localeCompare(b.id))
  }

  /**
   * The attempt a command should act on: the most recent one for this scenario
   * that has not been abandoned. Submitted attempts stay active — the grill
   * runs after submission.
   */
  async activeAttempt(scenario: string): Promise<Attempt | null> {
    const all = await this.listAttempts()
    const open = all.filter((a) => a.scenario === scenario && a.abandonedAt === null)
    return open.length > 0 ? open[open.length - 1]! : null
  }
}
