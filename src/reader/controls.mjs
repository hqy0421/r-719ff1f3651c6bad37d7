import { readSelection, readingPosition } from './selection.mjs'

function cardControls(node) {
  const note = node.querySelector('[data-note]')
  const read = node.querySelector('[data-read]')
  const rows = Array.from(node.querySelectorAll('[data-row-check]:checked'), item =>
    item.dataset.rowCheck)
  const table = node.querySelector('[data-table-window]')
  return {
    note: note.value,
    read: read.checked,
    rows,
    tableLeft: table ? Math.round(table.scrollLeft) : null
  }
}

function focusState(board) {
  const node = board.document.activeElement
  if (!board.surface.contains(node)) return null
  const card = node.closest('[data-card]')
  if (!card) return null
  let field = 'card'
  if (node.hasAttribute('data-note')) field = 'note'
  else if (node.hasAttribute('data-read')) field = 'read'
  else if (node.hasAttribute('data-row-check')) field = 'row:' + node.dataset.rowCheck
  else if (node.hasAttribute('data-table-window')) field = 'table'
  else if (node.dataset.action) field = node.dataset.action
  const focused = { id: card.dataset.card, field }
  if (field === 'note') {
    focused.start = node.selectionStart
    focused.end = node.selectionEnd
    focused.direction = node.selectionDirection
  }
  return focused
}

export function captureReader(board) {
  return {
    position: readingPosition(board),
    focus: focusState(board),
    selection: readSelection(board.surface),
    controls: Object.fromEntries(board.cardNodes().map(node => [node.dataset.card, cardControls(node)]))
  }
}

function cardField(node, field) {
  if (field === 'card') return node
  if (field === 'note') return node.querySelector('[data-note]')
  if (field === 'read') return node.querySelector('[data-read]')
  if (field === 'table') return node.querySelector('[data-table-window]')
  if (field.startsWith('row:')) {
    const row = field.slice(4)
    return Array.from(node.querySelectorAll('[data-row-check]'))
      .find(item => item.dataset.rowCheck === row) ?? null
  }
  return Array.from(node.querySelectorAll('[data-action]'))
    .find(item => item.dataset.action === field) ?? null
}

function restoreSelection(board, selection) {
  const card = board.card(selection.id)
  const copy = card?.querySelector('[data-copy]')
  if (!copy) return
  const range = board.document.createRange()
  const walker = board.document.createTreeWalker(copy, 4)
  let consumed = 0
  let startNode = null
  let startOffset = 0
  let endNode = null
  let endOffset = 0
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = node.data.length
    if (!startNode && selection.start <= consumed + length) {
      startNode = node
      startOffset = selection.start - consumed
    }
    if (!endNode && selection.end <= consumed + length) {
      endNode = node
      endOffset = selection.end - consumed
      break
    }
    consumed += length
  }
  if (!startNode || !endNode) return
  range.setStart(startNode, startOffset)
  range.setEnd(endNode, endOffset)
  const window = board.document.defaultView
  const native = window.getSelection()
  native.removeAllRanges()
  native.addRange(range)
}

export function restoreReader(board, state) {
  for (const [id, control] of Object.entries(state.controls)) {
    const card = board.card(id)
    if (!card) continue
    const note = card.querySelector('[data-note]')
    if (note && note.value !== control.note) note.value = control.note
    const read = card.querySelector('[data-read]')
    if (read) read.checked = control.read
    for (const box of card.querySelectorAll('[data-row-check]')) {
      box.checked = control.rows.includes(box.dataset.rowCheck)
    }
    const table = card.querySelector('[data-table-window]')
    if (table && control.tableLeft !== null) table.scrollLeft = control.tableLeft
  }
  board.frame.scrollTop = state.position.top
  if (state.focus) {
    const card = board.card(state.focus.id)
    const field = card ? cardField(card, state.focus.field) : null
    if (field) {
      field.focus({ preventScroll: true })
      if (state.focus.field === 'note' && typeof field.setSelectionRange === 'function') {
        field.setSelectionRange(state.focus.start, state.focus.end, state.focus.direction ?? 'none')
      }
    }
  }
  if (state.selection) restoreSelection(board, state.selection)
}

function focusChanged(before, after) {
  if (!before) return false
  return !after || before.id !== after.id || before.field !== after.field ||
    before.start !== after.start || before.end !== after.end || before.direction !== after.direction
}

export function readerDifferences(before, after) {
  const draftLosses = []
  const readLosses = []
  const tableLosses = []
  for (const [id, state] of Object.entries(before.controls)) {
    const current = after.controls[id]
    if (state.note && state.note !== current?.note) draftLosses.push(id)
    if (state.read && !current?.read) readLosses.push(id)
    const differentRows = state.rows.some(row => !current?.rows.includes(row))
    if (differentRows || (state.tableLeft && state.tableLeft !== current?.tableLeft)) tableLosses.push(id)
  }
  const selectionLost = Boolean(before.selection && (
    before.selection.id !== after.selection?.id || before.selection.text !== after.selection?.text
  ))
  const anchorChanged = Boolean(before.position.card && before.position.card !== after.position.card)
  return {
    draftLosses,
    readLosses,
    tableLosses,
    focusLost: focusChanged(before.focus, after.focus),
    selectionLost,
    anchorChanged,
    scrollDelta: after.position.top - before.position.top
  }
}
