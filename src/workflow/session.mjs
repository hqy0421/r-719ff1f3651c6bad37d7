import { prepareRevision, editionDelta } from '../manuscript/revision.mjs'
import { compareReports } from '../measure/compare.mjs'
import { captureReader, restoreReader } from '../reader/controls.mjs'
import { SerialDesk } from './inbox.mjs'

export class PressSession {
  constructor({ opening, board, inbox, recorder, history, busy, onReport, onHold }) {
    this.opening = opening
    this.board = board
    this.inbox = inbox
    this.recorder = recorder
    this.history = history
    this.serial = new SerialDesk(busy)
    this.onReport = onReport
    this.onHold = onHold ?? (() => {})
    this.current = opening
    this.latest = null
    this.comparison = null
    this.board.rebuild(opening)
  }

  reset() {
    if (this.serial.running) return false
    this.inbox.reset()
    this.current = this.opening
    this.latest = null
    this.comparison = null
    this.board.rebuild(this.opening)
    this.board.setFilter('all')
    this.board.frame.scrollTop = 0
    return true
  }

  apply(id, mode) {
    return this.serial.submit(async () => {
      const batch = this.inbox.get(id)
      if (!batch) throw new RangeError('来稿栏没有这份修订')
      return this.commit(batch, mode, '手动来稿')
    })
  }

  stream(mode) {
    const batches = this.inbox.stream()
    return Promise.allSettled(batches.map(batch =>
      this.serial.submit(() => this.commit(batch, mode, '连续来稿'))
    ))
  }

  async commit(batch, mode, channel) {
    if (this.inbox.wasApplied(batch.id)) throw new RangeError('该修订已使用')
    const target = prepareRevision(this.current, batch)
    const report = await this.recorder.record(target, mode)
    this.finish(batch, target, report, channel)
    return report
  }

  finish(batch, target, report, channel) {
    this.current = target
    this.latest = report
    this.inbox.applied(batch.id)
    report.editionDelta = editionDelta(report.beforeEdition, report.afterEdition)
    this.history.add(batch, report, channel)
    this.onReport(report)
  }

  async runComparison(id) {
    const batch = this.inbox.get(id)
    if (!batch || this.inbox.wasApplied(id)) throw new RangeError('请选择一份未采用的修订')
    const target = prepareRevision(this.current, batch)
    const baseline = captureReader(this.board)
    const first = await this.recorder.record(target, 'incremental')
    this.restoreBaseline(baseline)
    const second = await this.recorder.record(target, 'rebuild')
    this.comparison = compareReports(first, second)
    if (!this.comparison.mode) {
      this.restoreBaseline(baseline)
      this.onHold(this.comparison)
      return this.comparison
    }
    const chosen = this.comparison.mode === 'incremental' ? first : second
    if (chosen !== second) {
      this.restoreBaseline(baseline)
      this.board.update(target, chosen.mode)
    }
    this.finish(batch, target, chosen, '双策略对照')
    return this.comparison
  }

  restoreBaseline(saved) {
    this.board.rebuild(this.current)
    this.board.setFilter(this.board.filter)
    restoreReader(this.board, saved)
  }

  compare(id) {
    return this.serial.submit(() => this.runComparison(id))
  }
}
