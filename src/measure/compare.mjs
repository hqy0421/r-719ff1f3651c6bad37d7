import { mutationCost } from './mutations.mjs'

export const modeLabels = Object.freeze({
  incremental: '局部更新',
  rebuild: '整页重建'
})

function costOf(report) {
  return mutationCost(report.measurements.mutations)
}

function chooseByCost(left, right) {
  const leftCost = costOf(left)
  const rightCost = costOf(right)
  if (leftCost !== rightCost) return leftCost < rightCost ? left : right
  const leftTime = left.measurements.writeMs
  const rightTime = right.measurements.writeMs
  return leftTime <= rightTime ? left : right
}

export function notableContinuityLoss(changes) {
  return changes.draftLosses.length > 0 || changes.readLosses.length > 0 ||
    changes.tableLosses.length > 0 || changes.focusLost || changes.selectionLost ||
    changes.anchorChanged
}

const unchangedState = Object.freeze({
  draftLosses: [],
  readLosses: [],
  tableLosses: [],
  focusLost: false,
  selectionLost: false,
  anchorChanged: false
})

export function preservesEditorialState(report) {
  return !notableContinuityLoss(report?.continuity?.changes ?? unchangedState)
}

export function compareReports(first, second) {
  const preserves = {
    [first.mode]: preservesEditorialState(first),
    [second.mode]: preservesEditorialState(second)
  }
  const qualified = [first, second].filter(preservesEditorialState)
  const costDelta = costOf(second) - costOf(first)
  const writeDelta = Math.round((second.measurements.writeMs - first.measurements.writeMs) * 100) / 100
  if (qualified.length === 0) {
    return {
      first,
      second,
      costDelta,
      writeDelta,
      preserves,
      mode: null,
      basis: '两条路径都会丢失编校现场（旁注、阅读标记、焦点或阅读位置），暂不建议采用；请先保留现场再试跑。'
    }
  }
  const chosen = qualified.length === 1 ? qualified[0] : chooseByCost(qualified[0], qualified[1])
  const basis = qualified.length === 1
    ? '只有' + modeLabels[chosen.mode] + '能保住编校现场，据此建议，不再比较成本。'
    : '两条路径都保住编校现场，再以记录的直接 DOM 改动次数排序，同次时比较同步写入耗时。'
  return {
    first,
    second,
    costDelta,
    writeDelta,
    preserves,
    mode: chosen.mode,
    basis
  }
}

export function pressLimit(mode) {
  return mode === 'incremental' ? 26 : 120
}

export function summarizeReport(report) {
  const { measurements, continuity } = report
  return {
    mode: report.mode,
    from: report.from,
    to: report.to,
    added: measurements.mutations.added,
    removed: measurements.mutations.removed,
    mutationRecords: measurements.mutations.records,
    frames: measurements.marks.length - 1,
    extentDelta: measurements.movement.extentDelta,
    firstMs: measurements.firstMs,
    writeMs: measurements.writeMs,
    viewportWidth: measurements.afterLayout.width,
    lost: notableContinuityLoss(continuity.changes)
  }
}
