import type { ClientModule } from 'claude-code'

// A Client module, so the scan moves on the surface clock without redrawing the hint line.

// One run of the context bar as register.tsx lays it out: a glyph repeated, or the percent's text.
// An empty color is dim default text: palette slot 8 vanishes on dark backgrounds.
export type BarRun = { glyph: string; color: string; text: string }
// While a turn runs: the head's colors and how many times a second it crosses the bar.
// comet: the colors are hex, so the tail fades cell by cell into what lies under it.
export type BarScan = { head: string; body: string; comet?: boolean; passes: number }
export type BarProps = { runs: BarRun[]; scan?: BarScan; frameMs: number }
type Drawn = { text: string; color: string; dim: boolean }
type Anim = { at: number } // passes done; the fraction is the head's place

// Where the colors are theme keys: 2 cells in the head color, 4 in the body color, 6 dim. At 60 frames
// a second, MAX_PASSES keeps a frame's step under 8 cells, so the head glides and does not jump.
const HEAD = 2
const BODY = 6
const MARK = '┃'
const TAIL = 12
const COMET_TAIL = 22
export const MAX_PASSES = 3

function mix(a: string, b: string, t: number): string {
  const ch = (h: string, i: number) => parseInt(h.slice(1 + 2 * i, 3 + 2 * i), 16)
  return '#' + [0, 1, 2].map(i => Math.round(ch(a, i) + (ch(b, i) - ch(a, i)) * t).toString(16).padStart(2, '0')).join('')
}

// The comet: a white-hot tip, one cell in the head color, then the body color fading into the cell
// beneath, the track, the fill or the mark, so the light leaves no edge behind it.
function cometColor(scan: BarScan, under: string, d: number): string {
  if (d === 0) return mix(scan.head, '#ffffff', 0.55)
  if (d === 1) return scan.head
  return mix(scan.body, under, ((d - 1) / (COMET_TAIL - 1)) ** 1.3)
}

// The cells as the bar draws them at `at` passes: every cell as given but the head's. Dim color
// on a fill slot turns it gray in many terminals, so the fill keeps its color under the scan.
// The head and its tail are heavy on the track too, so it shows at any context size. The
// auto-compact mark keeps its glyph under the head and only takes the light's color, undimmed,
// so the compaction point never leaves the bar.
export function scanCells(runs: BarRun[], scan: BarScan | undefined, at: number): Drawn[] {
  const cells = runs.flatMap(run => Array.from(run.text, ch => ({ ch, color: run.color, isText: run.glyph === 'text', isMark: run.glyph === MARK })))
  const tail = scan?.comet ? COMET_TAIL : TAIL
  const head = Math.floor((at % 1) * (cells.length + tail))
  return cells.map((cell, i) => {
    const d = head - i
    if (!scan || cell.isText || d < 0 || d >= tail) return { text: cell.ch, color: cell.color, dim: !cell.color }
    if (scan.comet) return { text: cell.isMark ? MARK : '━', color: cometColor(scan, cell.color, d), dim: false }
    const color = d < HEAD ? scan.head : scan.body
    if (cell.isMark) return { text: MARK, color, dim: false }
    return { text: '━', color, dim: d >= BODY }
  })
}

// Runs of one color and strength share a Text: a cell each would be some 200 elements.
function joined(cells: Drawn[]): Drawn[] {
  const out: Drawn[] = []
  for (const cell of cells) {
    const last = out[out.length - 1]
    if (last && last.color === cell.color && last.dim === cell.dim) last.text += cell.text
    else out.push({ ...cell })
  }
  return out
}

// Per instance: the props of the last call, for the timer that outlives it, and the timer's stop.
const latest = new WeakMap<object, BarProps>()
const stops = new WeakMap<object, () => void>()

const Bar: ClientModule<BarProps, Anim> = (props, surface) => {
  const { Box, Text } = surface.elements
  latest.set(surface, props)
  const s = surface.state ?? { at: 0 }
  if (props.scan && !stops.has(surface)) {
    const stop = surface.every(props.frameMs, () => {
      const now = latest.get(surface)!
      if (!now.scan) {
        stop()
        stops.delete(surface)
        return
      }
      const passes = Math.min(MAX_PASSES, now.scan.passes)
      surface.setState({ at: (surface.state?.at ?? 0) + (now.frameMs / 1000) * passes })
    })
    stops.set(surface, stop)
  }
  return (
    <Box>
      {joined(scanCells(props.runs, props.scan, s.at)).map((run, i) => run.color
        ? <Text key={`bar-${i}`} color={run.color} dimColor={run.dim} wrap="truncate-end">{run.text}</Text>
        : <Text key={`bar-${i}`} dimColor wrap="truncate-end">{run.text}</Text>)}
    </Box>
  )
}

export default Bar
