// A preset-scoped plugin that removes every tool the child would inherit from
// the host plane. An empty `plugins: []` preset does NOT remove inherited
// tools in DSH 0.3.0-rc.2; T0-1 proved that (23 tools remained). This plugin
// makes the reviewer preset actually no-tool, except activation-scoped
// `structured_output` which the host adds after preset mount.
import fs from 'node:fs'

export const name = 't0-restrict'
export const inject = ['tools']

export function apply(ctx, config = {}) {
  const tools = ctx.get('tools')
  const keep = new Set(config.keep ?? [])
  const inherited = tools.getAll().map((tool) => tool.name)
  // tools.getAll() at preset mount time lists host-plane tools only. Tools
  // registered later on an ancestor/own agent scope (delegation controls) are
  // also inherited but not in that snapshot, so the probe names them too.
  const deny = [...new Set([
    ...inherited,
    ...(config.alsoDeny ?? []),
  ])].filter((name) => !keep.has(name))
  const dispose = tools.restrict({ deny })
  if (typeof ctx.on === 'function') ctx.on('dispose', dispose)
  const out = config.out
  if (out) {
    try {
      // Observability for the probe only; not required by the restriction.
      fs.appendFileSync(out, JSON.stringify({ denied: deny }) + '\n')
    } catch {}
  }
}
