// T0 activation probe: mounts inside a throwaway DSH profile and exercises the
// real subagent spawn primitive against a no-tools agent preset.
//
// Inputs (plugin config): out (JSON report path), cwd (parent session cwd).
// The plugin never reads workspace documents: it only starts reviewer agents
// with a fixed prompt, records what the host returned, and exits the process.
import fs from 'node:fs'
import path from 'node:path'
import { randomUUID } from 'node:crypto'

export const name = 't0-probe'
export const inject = []

const SCHEMA = {
  type: 'object',
  additionalProperties: false,
  properties: {
    verdict: { type: 'string', enum: ['pass', 'fail'] },
    summary: { type: 'string' },
    criteria: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        properties: {
          id: { type: 'string' },
          verdict: { type: 'string', enum: ['pass', 'fail'] },
          reason: { type: 'string' },
        },
        required: ['id', 'verdict', 'reason'],
      },
    },
  },
  required: ['verdict', 'summary', 'criteria'],
}

const PROMPT = 'This is a transport probe, not a code review. Return verdict "pass", summary "T0 probe ok", criteria [{"id":"c1","verdict":"pass","reason":"ok"}]. You have no repository tools. Use the structured_output tool exactly once with those values.'

const DEFAULT_PROMPT = `${PROMPT} Keep this answer short.`
const LONG_PROMPT = `${PROMPT} Before calling structured_output, write out a careful 1500-word explanation of why transport probes should avoid repository tools. Then call structured_output.`

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function errorInfo(error) {
  if (error instanceof Error) {
    return { name: error.name, message: error.message, stack: error.stack, cause: error.cause instanceof Error ? error.cause.message : String(error.cause ?? '') }
  }
  return { name: typeof error, message: String(error) }
}

function serializable(value) {
  try {
    return JSON.parse(JSON.stringify(value))
  } catch {
    return { unserializable: true, preview: String(value).slice(0, 1000) }
  }
}

async function settle(promise, ms) {
  let timer
  const timeout = new Promise((resolve) => {
    timer = setTimeout(() => resolve({ state: 'timeout' }), ms)
  })
  const settled = Promise.resolve(promise).then(
    (value) => ({ state: 'resolved', value }),
    (error) => ({ state: 'rejected', error: errorInfo(error) }),
  )
  try {
    return await Promise.race([settled, timeout])
  } finally {
    clearTimeout(timer)
  }
}

function resultShape(value) {
  if (value === null || typeof value !== 'object') return { type: typeof value, value: serializable(value) }
  const own = Object.getOwnPropertyNames(value)
  const shape = {}
  for (const key of own) {
    const v = value[key]
    shape[key] = Array.isArray(v)
      ? { kind: 'array', length: v.length }
      : v instanceof Date
        ? { kind: 'date', value: v.toISOString() }
        : v === null
          ? null
          : typeof v === 'object'
            ? { kind: 'object', keys: Object.keys(v).slice(0, 20) }
            : { kind: typeof v, value: typeof v === 'string' ? v.slice(0, 300) : v }
  }
  return { own, shape, json: serializable(value) }
}

export async function apply(ctx, config = {}) {
  const outPath = config.out || process.env.T0_PROBE_OUT
  if (!outPath) throw new Error('t0-probe needs config.out')
  const cwd = config.cwd || process.cwd()
  const report = { startedAt: new Date().toISOString(), cwd, checks: {} }
  const flush = () => {
    report.finishedAt = new Date().toISOString()
    fs.writeFileSync(outPath, JSON.stringify(report, null, 2) + '\n')
  }
  flush()

  void (async () => {
    let exitCode = 1
    try {
      await ctx.get('loader')?.await()
      const agents = ctx.get('agents')
      const subagents = ctx.get('subagents')
      const defaultModel = ctx.get('agentDefaultModel')
      if (!agents || !subagents) throw new Error('agents or subagents service unavailable')
      report.services = {
        agents: !!agents, subagents: !!subagents,
        appExit: !!ctx.get('appExit'), loader: !!ctx.get('loader'),
        defaultModel: !!defaultModel,
        workspaceRegistry: !!ctx.get('workspaceRegistry'),
        sessions: !!ctx.get('sessions'),
      }
      const selection = defaultModel?.currentSelection?.() ?? config.selection ?? { provider: 't0-provider', model: 't0-model' }
      report.selection = selection

      const parentHandle = await agents.create({
        sessionId: `t0-parent-${randomUUID()}`,
        meta: { cwd },
        agentOptions: { ...selection },
      })
      const parent = parentHandle.agent
      report.parent = { id: parent.id }
      const before = await parent.session.readEvents()
      report.parent.eventsBefore = before.length

      const makeInput = (suffix, text = DEFAULT_PROMPT) => ({
        provider: 'spawn',
        label: `t0-reviewer-${suffix}`,
        prompt: [{ type: 'text', text }],
        signal: new AbortController().signal,
        parent,
        agentPreset: 't0-reviewer',
        outputSchema: SCHEMA,
        inheritsParentContext: false,
        delivery: 'caller',
      })

      // T0-1: creation + tools + structured output (two calls for stability).
      report.checks.structured = []
      let firstActivation = null
      for (let i = 0; i < 2; i++) {
        const attempt = {}
        try {
          const activation = await subagents.startActivation(makeInput(`structured-${i}`))
          attempt.signalSupplied = true
          if (i === 0) firstActivation = activation
          attempt.activationShape = resultShape(activation)
          let child = agents.get(activation.childId)
          for (let n = 0; n < 30 && !child; n++) {
            await sleep(50)
            child = agents.get(activation.childId)
          }
          attempt.childFound = !!child
          if (child) {
            attempt.childId = child.id
            try {
              const tools = child.ctx?.tools?.getAll?.(child)
              attempt.tools = Array.isArray(tools) ? tools.map((t) => t.name) : tools === undefined ? null : Object.keys(tools)
            } catch (error) {
              attempt.toolsError = errorInfo(error)
            }
          }
          const outcome = await settle(activation.result, 120000)
          attempt.outcome = outcome.state
          if (outcome.state === 'resolved') {
            const result = outcome.value
            attempt.resultShape = resultShape(result)
            attempt.structured = result?.structured ?? result?.structuredOutput ?? result?.value ?? null
          } else if (outcome.state === 'rejected') {
            attempt.error = outcome.error
          }
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.structured.push(attempt)
        flush()
        if (i === 0) {
          try {
            const disposeResult = await settle(firstActivation?.dispose?.(), 10000)
            attempt.disposeAfterResult = disposeResult.state
            attempt.disposeTwice = await settle(firstActivation?.dispose?.(), 10000).then((x) => x.state)
          } catch (error) {
            attempt.disposeError = errorInfo(error)
          }
        }
      }

      const afterStructured = await parent.session.readEvents()
      const newEvents = afterStructured.slice(before.length)
      report.parent.newEventTypes = newEvents.map((e) => e?.type ?? e?.kind ?? Object.keys(e ?? {}).join(','))
      report.parent.newEventsJson = serializable(newEvents).slice?.(0, 6) ?? serializable(newEvents)

      // T0-2: a child admitted while the owner root runs its own turn must
      // still settle after that root turn reaches idle, without the result
      // being delivered as an extra user/assistant message to the root.
      {
        const attempt = {}
        try {
          const activation = await subagents.startActivation(makeInput('after-root-turn'))
          attempt.childId = activation.childId
          const beforeTurn = await parent.session.readEvents()
          const follow = parent.followup({
            content: [{ type: 'text', text: 'Reply with exactly one word: READY' }],
            source: { kind: 'user' },
          })
          attempt.followup = await settle(follow, 30000).then((x) => x.state)
          const idle = await settle(parent.whenIdle(), 120000)
          attempt.parentIdleAfterChildStart = idle.state
          const afterTurn = await parent.session.readEvents()
          const added = afterTurn.slice(beforeTurn.length)
          attempt.parentNewEventTypes = added.map((e) => e?.type ?? e?.kind ?? Object.keys(e ?? {}).join(','))
          attempt.parentNewEventKinds = added.map((e) => ({
            type: e?.type ?? e?.kind,
            role: e?.message?.role ?? e?.role ?? e?.payload?.message?.role,
            channel: e?.message?.channel ?? e?.payload?.message?.channel,
          })).slice(0, 30)
          const outcome = await settle(activation.result, 120000)
          attempt.outcome = outcome.state
          if (outcome.state === 'resolved') attempt.resultShape = resultShape(outcome.value)
          else if (outcome.state === 'rejected') attempt.error = outcome.error
          attempt.dispose = await settle(activation.dispose?.(), 10000).then((x) => x.state)
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.rootTurn = attempt
        flush()
      }

      // T0-3a: a caller AbortController that is already aborted must reject
      // before publishing. Per the host contract the caller signal only covers
      // unpublished work; once startActivation resolves, dispose() is the
      // cancellation primitive (tested in T0-3b).
      {
        const attempt = {}
        const controller = new AbortController()
        const input = makeInput('abort', LONG_PROMPT)
        input.signal = controller.signal
        controller.abort(new Error('t0-abort-before-start'))
        try {
          const start = await settle(subagents.startActivation(input), 30000)
          attempt.start = start.state
          if (start.state === 'resolved') {
            const activation = start.value
            attempt.childId = activation.childId
            const outcome = await settle(activation.result, 30000)
            attempt.outcome = outcome.state
            if (outcome.state === 'rejected') attempt.error = outcome.error
            if (outcome.state === 'resolved') attempt.resultShape = resultShape(outcome.value)
            attempt.dispose = await settle(activation.dispose?.(), 10000).then((x) => x.state)
            attempt.disposeTwice = await settle(activation.dispose?.(), 10000).then((x) => x.state)
          } else if (start.state === 'rejected') {
            attempt.error = start.error
          }
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.abort = attempt
        flush()
      }

      // T0-3b: dispose() cancellation without AbortController.
      {
        const attempt = {}
        try {
          const activation = await subagents.startActivation(makeInput('dispose', LONG_PROMPT))
          attempt.childId = activation.childId
          await sleep(500)
          attempt.dispose = await settle(activation.dispose?.(), 10000).then((x) => x.state)
          const outcome = await settle(activation.result, 60000)
          attempt.outcome = outcome.state
          if (outcome.state === 'rejected') attempt.error = outcome.error
          if (outcome.state === 'resolved') attempt.resultShape = resultShape(outcome.value)
          attempt.disposeTwice = await settle(activation.dispose?.(), 10000).then((x) => x.state)
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.dispose = attempt
        flush()
      }

      // T0-4: disposing the owning parent while a reviewer is in flight.
      {
        const attempt = {}
        try {
          const activation = await subagents.startActivation(makeInput('parent-dispose', LONG_PROMPT))
          attempt.childId = activation.childId
          await sleep(500)
          attempt.parentDispose = await settle(parentHandle.dispose(), 15000).then((x) => x.state)
          const outcome = await settle(activation.result, 30000)
          attempt.outcome = outcome.state
          if (outcome.state === 'rejected') attempt.error = outcome.error
          if (outcome.state === 'resolved') attempt.resultShape = resultShape(outcome.value)
          if (outcome.state === 'timeout') {
            attempt.cleanupDispose = await settle(activation.dispose?.(), 10000).then((x) => x.state)
          }
          attempt.disposeTwice = await settle(activation.dispose?.(), 10000).then((x) => x.state)
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.parentDispose = attempt
        flush()
      }
      // T0-4b: archiving the root with stopActivity. This is the host UI's
      // real "归档" path; unlike dispose(), it asks every provider to stop.
      {
        const attempt = {}
        try {
          const rootHandle2 = await agents.create({
            sessionId: `t0-parent-archive-${randomUUID()}`,
            meta: { cwd },
            agentOptions: { ...selection },
          })
          const root2 = rootHandle2.agent
          attempt.rootId = root2.id
          const input = makeInput('archive-root', LONG_PROMPT)
          input.parent = root2
          const activation = await subagents.startActivation(input)
          attempt.childId = activation.childId
          await sleep(500)
          const registry = ctx.get('workspaceRegistry')
          attempt.registryAvailable = !!registry
          if (registry?.archiveSession) {
            const ar = await settle(registry.archiveSession(root2.id, { stopActivity: true }), 30000)
            attempt.archive = ar.state
            if (ar.state === 'rejected') attempt.archiveError = ar.error
          }
          const outcome = await settle(activation.result, 30000)
          attempt.outcome = outcome.state
          if (outcome.state === 'resolved') attempt.resultShape = resultShape(outcome.value)
          else if (outcome.state === 'rejected') attempt.error = outcome.error
          if (outcome.state === 'timeout') {
            attempt.cleanupDispose = await settle(activation.dispose?.(), 10000).then((x) => x.state)
          }
          attempt.disposeTwice = await settle(activation.dispose?.(), 10000).then((x) => x.state)
          attempt.rootToolsAfterArchive = (() => {
            try { return agents.get(root2.id)?.ctx?.tools?.getAll?.()?.map((t) => t.name) ?? null } catch { return 'error' }
          })()
        } catch (error) {
          attempt.startError = errorInfo(error)
        }
        report.checks.archiveRoot = attempt
        flush()
      }
      exitCode = 0
    } catch (error) {
      report.fatal = errorInfo(error)
    } finally {
      flush()
      const exit = ctx.get('appExit')
      if (exit) exit(exitCode)
      else setTimeout(() => process.exit(exitCode), 50)
    }
  })()
}
