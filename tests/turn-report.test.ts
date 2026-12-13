import { expect, test } from 'claude-code/testing'
import { turnFigures, turnReport } from '../claude/register.tsx'

test('the turn report names the duration, the output tokens and the rate', () => {
  expect(turnFigures(2_000, 23_256)).toBe('2k out · 86 t/s')
  expect(turnFigures(0, 0)).toBe('0 out · 0 t/s') // a zero-length turn divides by nothing
  expect(turnReport(2_000, 23_256)).toBe('⏱ 23s · 2k out · 86 t/s')
  expect(turnReport(0, 0)).toBe('⏱ 0s · 0 out · 0 t/s') // a zero-length turn divides by nothing
  expect(turnReport(1_500, 65_000)).toBe('⏱ 1m 5s · 2k out · 23 t/s')
})

const usage = (output: number) => ({ input_tokens: 10, cache_creation_input_tokens: 0, cache_read_input_tokens: 0, output_tokens: output, model: 'claude-opus-5-5' })

test('the turn report is its own dim line that shrinks to fit the terminal', async ($, on) => {
  // The hook beneath the plugin answers each turn's usage, as the engine's does, and stands for
  // the engine's drawing of the turn line the report sits under.
  on('turn.complete', ($, e) => ({ text: 'done', usage: usage(e.agentId ? 500 : 2_000) } as never))
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['Baked for 23s'] }))
  await $.turn.complete({ answer: 'done', durationMs: 23_256, isAborted: false, turnId: 't1', reason: 'answer' } as never)
  const reportAt = async (columns: number) => {
    const ui = await $.ui.mount({ plugin: 'hairline', component: 'TurnDuration', requestId: 'TurnDuration', surface: 'terminal', viewport: { columns, rows: 24 }, props: { word: 'Baked', durationMs: 23_256 } })
    const found = await ui.find({ type: 'Text', text: /t\/s/ })
    await ui.unmount()
    return found
  }
  // The report shrinks by tiers to the terminal width: full, then figures, then the rate that always fits.
  const wide = await reportAt(100)
  expect(wide?.text).toBe('⏱ 23s · 2k out · 86 t/s')
  expect(wide?.props.dimColor).toBe(true)
  expect((await reportAt(20))?.text).toBe('2k out · 86 t/s')
  expect((await reportAt(8))?.text).toBe('86 t/s')
})

test('a subagent turn report draws under its Agent result', async ($, on) => {
  on('turn.complete', ($, e) => ({ text: 'done', usage: e.agentId ? usage(500) : usage(2_000) } as never))
  // The test's ui.render hook stands for the engine's drawing of the Agent result.
  on('ui.render', () => ({ type: 'Text', props: {}, children: ['agent done'] }))
  // The Agent tool itself does not run under the test: the hook beneath answers its record.
  let agentCallId = ''
  on('tool.call', { tool: 'Agent' }, ($, e) => {
    agentCallId = e.tool_use_id
    return { result: { agentId: 'agent-1', content: [], totalToolUseCount: 0, totalDurationMs: 5_000, totalTokens: 600, usage: { input_tokens: 100, output_tokens: 500, cache_creation_input_tokens: null, cache_read_input_tokens: null, server_tool_use: null, service_tier: null, cache_creation: null } } } as never
  })
  await $.tool.call({ tool: 'Agent', description: 'explore', prompt: 'go' } as never)
  await $.turn.complete({ answer: '', durationMs: 5_000, isAborted: false, turnId: 't2', agentId: 'agent-1', reason: 'answer' } as never)
  const ui = await $.ui.mount({ plugin: 'hairline', component: 'ToolResult', requestId: 'ToolResult', surface: 'terminal', viewport: { columns: 80, rows: 24 }, props: { tool: 'Agent', tool_use_id: agentCallId, output: {}, isErrored: false } })
  const line = await ui.find({ type: 'Text', text: /⏱/ })
  expect(line?.text).toBe('⏱ 5s · 500 out · 100 t/s')
  expect(line?.props.dimColor).toBe(true)
  // A narrow terminal shrinks the report by tiers; truncate-end is the last resort under the rate.
  expect(line?.props.wrap).toBe('truncate-end')
  await ui.unmount()
  // The subagent path shrinks by tiers too: at 12 columns the report is the rate alone.
  const narrow = await $.ui.mount({ plugin: 'hairline', component: 'ToolResult', requestId: 'ToolResult', surface: 'terminal', viewport: { columns: 12, rows: 24 }, props: { tool: 'Agent', tool_use_id: agentCallId, output: {}, isErrored: false } })
  const shrunk = await narrow.find({ type: 'Text', text: /t\/s/ })
  expect(shrunk?.text).toBe('100 t/s')
  await narrow.unmount()
  // The desktop app has theme keys: the report draws in the subtle theme key, no dimColor.
  const desktop = await $.ui.mount({ plugin: 'hairline', component: 'ToolResult', requestId: 'ToolResult', surface: 'desktop', viewport: { columns: 80, rows: 24 }, props: { tool: 'Agent', tool_use_id: agentCallId, output: {}, isErrored: false } })
  const desktopLine = await desktop.find({ type: 'Text', text: /⏱/ })
  expect(desktopLine?.text).toBe('⏱ 5s · 500 out · 100 t/s')
  expect(desktopLine?.props.color).toBe('subtle')
  expect(desktopLine?.props.dimColor).toBeUndefined()
  await desktop.unmount()
})