import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { mkdtemp, rm, readFile, appendFile, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { Store, STATE_DIR_NAME } from './store'
import { newId } from './ids'

let root: string
let store: Store

beforeEach(async () => {
  root = await mkdtemp(join(tmpdir(), 'leetagency-state-'))
  store = new Store(root)
})
afterEach(async () => {
  await rm(root, { recursive: true, force: true })
})

const eventsPath = () => join(root, STATE_DIR_NAME, 'events.ndjson')

describe('event log', () => {
  it('appends events as newline-delimited JSON', async () => {
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'scaffolded' })
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'check_run', data: { passed: false } })

    const raw = await readFile(eventsPath(), 'utf8')
    expect(raw.trimEnd().split('\n')).toHaveLength(2)

    const { events, corrupt } = await store.readEvents()
    expect(corrupt).toEqual([])
    expect(events.map((e) => e.type)).toEqual(['scaffolded', 'check_run'])
    expect(events[1]!.data).toEqual({ passed: false })
  })

  it('never rewrites history — earlier bytes are untouched by later appends', async () => {
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'scaffolded' })
    const first = await readFile(eventsPath(), 'utf8')
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'reset' })
    const after = await readFile(eventsPath(), 'utf8')
    expect(after.startsWith(first)).toBe(true)
  })

  it('skips a corrupt line instead of losing the whole history', async () => {
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'scaffolded' })
    await appendFile(eventsPath(), 'this is not json\n', 'utf8')
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'verdict' })

    const { events, corrupt } = await store.readEvents()
    expect(events.map((e) => e.type)).toEqual(['scaffolded', 'verdict'])
    expect(corrupt).toHaveLength(1)
    expect(corrupt[0]!.lineNumber).toBe(2)
  })

  it('accepts unknown event types so an older build can read a newer log', async () => {
    await store.appendEvent({ attemptId: 'att_1', scenario: 'demo', type: 'some_future_type' })
    const { events, corrupt } = await store.readEvents()
    expect(corrupt).toEqual([])
    expect(events[0]!.type).toBe('some_future_type')
  })

  it('returns empty when nothing has been written yet', async () => {
    expect(await store.readEvents()).toEqual({ events: [], corrupt: [] })
  })
})

describe('usage accounting', () => {
  it('records cache tokens so caching can be verified rather than assumed', async () => {
    await store.appendUsage({
      attemptId: 'att_1', callSite: 'grill', provider: 'anthropic', model: 'claude-opus-5',
      inputTokens: 12000, outputTokens: 800, cacheReadTokens: 11200, cacheCreationTokens: 0,
    })
    const { usage } = await store.readUsage()
    expect(usage[0]!.cacheReadTokens).toBe(11200)
    expect(usage[0]!.callSite).toBe('grill')
  })

  it('rejects an unknown call site', async () => {
    await expect(
      // @ts-expect-error deliberately invalid
      store.appendUsage({ attemptId: null, callSite: 'nonsense', provider: 'x', model: 'y', inputTokens: 1, outputTokens: 1 }),
    ).rejects.toThrow()
  })
})

describe('attempts', () => {
  it('creates and reloads an attempt with defaults applied', async () => {
    const a = await store.createAttempt('demo', './practice/demo')
    const loaded = await store.loadAttempt(a.id)
    expect(loaded?.scenario).toBe('demo')
    expect(loaded?.submittedAt).toBeNull()
    expect(loaded?.checkRuns).toEqual([])
    expect(loaded?.grill).toEqual({ turns: [], concluded: false })
  })

  it('returns null for an unknown attempt rather than throwing', async () => {
    expect(await store.loadAttempt('att_nope')).toBeNull()
  })

  it('survives a truncated attempt file', async () => {
    const a = await store.createAttempt('demo', './practice/demo')
    await writeFile(join(root, STATE_DIR_NAME, 'attempts', `${a.id}.json`), '{"id": "att_', 'utf8')
    expect(await store.loadAttempt(a.id)).toBeNull()
  })

  it('treats the most recent non-abandoned attempt as active', async () => {
    const first = await store.createAttempt('demo', './practice/demo')
    const second = await store.createAttempt('demo', './practice/demo')
    expect((await store.activeAttempt('demo'))?.id).toBe(second.id)

    second.abandonedAt = new Date().toISOString()
    await store.saveAttempt(second)
    expect((await store.activeAttempt('demo'))?.id).toBe(first.id)
  })

  it('keeps a submitted attempt active — the grill runs after submission', async () => {
    const a = await store.createAttempt('demo', './practice/demo')
    a.submittedAt = new Date().toISOString()
    await store.saveAttempt(a)
    expect((await store.activeAttempt('demo'))?.id).toBe(a.id)
  })

  it('scopes active attempts per scenario', async () => {
    await store.createAttempt('alpha', './practice/alpha')
    const beta = await store.createAttempt('beta', './practice/beta')
    expect((await store.activeAttempt('beta'))?.id).toBe(beta.id)
    expect((await store.activeAttempt('gamma'))).toBeNull()
  })
})

describe('ids', () => {
  it('sorts chronologically as plain strings', () => {
    const ids = Array.from({ length: 200 }, () => newId('att'))
    expect([...ids].sort()).toEqual(ids)
  })

  it('is unique across a tight loop', () => {
    const ids = Array.from({ length: 1000 }, () => newId('evt'))
    expect(new Set(ids).size).toBe(1000)
  })
})
