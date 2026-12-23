#!/usr/bin/env node
import { execFileSync } from 'node:child_process'
import { basename } from 'node:path'
import { createInterface } from 'node:readline'

const resource = { name: 'footer', uri: 'ui://hairline/footer', mimeType: 'application/json' }
const tool = {
  name: 'statusline',
  title: 'Hairline',
  description: 'Show the Hairline footer in Codex.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: resource.uri }] } },
}

function workspace(cwd) {
  if (!cwd) return ''
  try {
    const [top, common, branch] = execFileSync('git', [
      'rev-parse', '--show-toplevel', '--path-format=absolute', '--git-common-dir', '--abbrev-ref', 'HEAD',
    ], { cwd, encoding: 'utf8', timeout: 500, stdio: ['ignore', 'pipe', 'ignore'] }).trimEnd().split(/\r?\n/)
    const main = common.replace(/[\\/]\.git$/, '')
    const name = main === top ? basename(top) : `${basename(main)} (${basename(top)})`
    return branch === 'HEAD' ? name : `${name} · ${branch}`
  } catch {
    return basename(cwd)
  }
}

const text = (value, color) => ({ type: 'text', props: { color }, children: [value] })

function render({ thread = {}, account }) {
  const { model, usage, agent, id } = thread
  const windows = account?.rate_limits ?? []
  const limits = windows.find(w => w.limit_id === 'codex') ?? windows[0]
  const fields = []
  const folder = workspace(thread.workspace?.cwd)
  if (folder) fields.push(text(folder.replace(/[\x00-\x1f\x7f]/g, ' ').slice(0, 52), 'cyan'))
  fields.push({ type: 'spacer' })
  if (agent?.state && agent.state !== 'ready') fields.push(text(agent.state, 'accent'))
  fields.push({ type: 'spacer' })
  for (const window of [limits?.primary_limit, limits?.secondary_limit]) {
    const label = { 300: '5h', 10080: '7d' }[window?.window_minutes]
    if (label && Number.isFinite(window.used_percent)) {
      fields.push(text(`${label} ${Math.round(window.used_percent)}%`, window.used_percent >= 95 ? 'red' : 'primary'))
    }
  }
  fields.push(text([model?.display_name || 'Codex', model?.reasoning_level].filter(Boolean).join(' '), 'status-model'))
  if (id) fields.push(text(id.slice(0, 8), 'status-metadata'))
  const row = { type: 'row', props: { gap: 1 }, children: fields }
  const context = usage?.context
  const used = context?.used_percentage ?? (context?.used_tokens * 100 / context?.context_window_size)
  if (!Number.isFinite(used)) return row
  // Codex supplies no viewport width.
  const pct = Math.max(0, Math.min(100, Math.round(used)))
  const filled = Math.round(pct * 12 / 100)
  const bar = { type: 'row', props: { gap: 0 }, children: [
    text('━'.repeat(filled), pct >= 90 ? 'red' : pct >= 70 ? 'yellow' : 'green'),
    text(`${pct}%`, 'primary'),
    text('─'.repeat(12 - filled), 'status-metadata'),
  ] }
  fields.unshift(bar)
  return row
}

function respond(method, params) {
  switch (method) {
    case 'initialize':
      return { protocolVersion: '2025-06-18', capabilities: { tools: {}, resources: {} },
        serverInfo: { name: 'hairline', version: '1.0' } }
    case 'ping': return {}
    case 'tools/list': return { tools: [tool] }
    case 'tools/call':
      if (params.name !== tool.name) throw new TypeError()
      return { content: [{ type: 'text', text: resource.uri }] }
    case 'resources/list': return { resources: [resource] }
    case 'resources/templates/list': return { resourceTemplates: [] }
    case 'resources/read':
      if (params.uri !== resource.uri) throw new TypeError()
      const state = params._meta?.['com.openai/codex-statusline-state'] ?? {}
      return { contents: [{ ...resource, text: JSON.stringify(render(state)) }] }
  }
}

for await (const line of createInterface({ input: process.stdin })) {
  const reply = { jsonrpc: '2.0', id: null }
  try {
    const request = JSON.parse(line)
    if (typeof request?.method !== 'string') {
      reply.error = { code: -32600, message: 'Invalid request' }
    } else {
      if (!('id' in request)) continue
      reply.id = request.id
      reply.result = respond(request.method, request.params ?? {})
      if (!reply.result) reply.error = { code: -32601, message: 'Method not found' }
    }
  } catch (error) {
    reply.error = error instanceof SyntaxError
      ? { code: -32700, message: 'Parse error' }
      : { code: -32602, message: 'Invalid parameters' }
  }
  console.log(JSON.stringify(reply))
}
