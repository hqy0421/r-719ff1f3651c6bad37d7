import assert from 'node:assert/strict'
import test from 'node:test'
import { chromium, eventually } from './chromium.mjs'

test('built workbench exercises native input, mutation observation, layout, and normal delivery', {
  timeout: 45000
}, async t => {
  const browser = await chromium({ output: true })
  t.after(() => browser.close())
  const page = await browser.open()
  const run = expression => page.evaluate(expression)
  t.diagnostic(browser.version.product)

  assert.deepEqual(await run(`[
    document.querySelectorAll('[data-lane]').length,
    document.querySelectorAll('[data-card]').length,
    new URL(location.href).hostname,
    typeof MutationObserver,
    document.querySelector('[data-frame]').clientHeight > 300
  ]`), [3, 12, '127.0.0.1', 'function', true])

  await run(`document.querySelector('[data-card="credits"] [data-note]').focus()`)
  await page.call('Input.insertText', { text: '核对材料出处' })
  await run(`document.querySelector('[data-revision="quote-copy"] [data-action="apply"]').click()`)
  await eventually(() => run(`document.querySelector('[data-current]').dataset.revisionId === 'quote-copy'
    && document.querySelector('[data-current]').dataset.busy === 'false'`))
  assert.equal(await run(`document.querySelector('[data-card="credits"] [data-note]').value`),
    '核对材料出处')
  assert.match(await run(`document.querySelector('[data-card="coordinates"] [data-copy]').textContent`),
    /四号标尺/)
  assert.equal(await run(`document.querySelector('[data-metric="records"] dd').textContent`), '1')

  await run(`document.querySelector('[data-action="verify-press"]').click()`)
  assert.match(await run(`document.querySelector('[data-result="approval"]').textContent`), /可交印/)
  await run(`document.querySelector('[data-action="reset"]').click()
    document.querySelector('[data-field="mode"]').value = 'rebuild'
    document.querySelector('[data-revision="quote-copy"] [data-action="apply"]').click()`)
  await eventually(() => run(`document.querySelector('[data-current]').dataset.revisionId === 'quote-copy'
    && document.querySelector('[data-current]').dataset.busy === 'false'`))
  assert.equal(await run(`document.querySelector('[data-metric="added"] dd').textContent`), '4')
  assert.match(await run(`document.querySelector('[data-pane="report"]').textContent`), /整页重建/)
  assert.equal(await run(`document.querySelector('[data-card="credits"] [data-note]').value`), '')
})

function ready(page) {
  return eventually(() => page.evaluate(
    `document.querySelector('[data-current]').dataset.busy === 'false'`))
}

test('dual strategy measures both paths from one edition, window and editorial state', {
  timeout: 45000
}, async t => {
  const browser = await chromium({ output: true })
  t.after(() => browser.close())
  const page = await browser.open()
  const run = expression => page.evaluate(expression)
  t.diagnostic(browser.version.product)

  await run(`document.querySelector('[data-card="tide-window"] [data-note]').focus()`)
  await page.call('Input.insertText', { text: '核对题注' })
  await run(`document.querySelector('[data-frame]').scrollTop = 40`)
  await run(`document.querySelector('[data-revision="two-pass"] [data-action="compare"]').click()`)
  await ready(page)

  const sides = await run(`Array.from(document.querySelectorAll('[data-side]'), pane => [
    pane.dataset.side,
    pane.dataset.preserves,
    pane.querySelector('p.muted').textContent,
    pane.querySelector('[data-metric="notes"] dd').textContent
  ])`)
  assert.deepEqual(sides, [
    ['incremental', 'false', 'opening → two-pass', '1'],
    ['rebuild', 'false', 'opening → two-pass', '1']
  ])
  assert.equal(await run(`document.querySelector('[data-recommendation]').dataset.recommendation`), 'none')
  assert.match(await run(`document.querySelector('[data-recommendation-label]').textContent`), /暂不建议/)
  assert.equal(await run(`document.querySelectorAll('[data-history="two-pass"]').length`), 0)
  assert.equal(await run(`document.querySelector('[data-current]').dataset.revisionId`), 'opening')
  assert.equal(await run(`document.querySelector('[data-card="tide-window"] [data-note]').value`),
    '核对题注')
})

test('a path that keeps the editorial state is recommended before cost is compared', {
  timeout: 45000
}, async t => {
  const browser = await chromium({ output: true })
  t.after(() => browser.close())
  const page = await browser.open()
  const run = expression => page.evaluate(expression)
  t.diagnostic(browser.version.product)

  await run(`document.querySelector('[data-card="credits"] [data-note]').focus()`)
  await page.call('Input.insertText', { text: '核对出处' })
  await run(`document.querySelector('[data-revision="two-pass"] [data-action="compare"]').click()`)
  await ready(page)

  assert.deepEqual(await run(`Array.from(document.querySelectorAll('[data-side]'), pane => [
    pane.dataset.side, pane.dataset.preserves
  ])`), [['incremental', 'true'], ['rebuild', 'false']])
  assert.equal(await run(`document.querySelector('[data-recommendation]').dataset.recommendation`),
    'incremental')
  assert.match(await run(`document.querySelector('[data-recommendation] p').textContent`),
    /保住编校现场/)
  assert.equal(await run(`document.querySelectorAll('[data-history="two-pass"]').length`), 1)
  assert.equal(await run(`document.querySelector('[data-current]').dataset.revisionId`), 'two-pass')
  assert.equal(await run(`document.querySelector('[data-card="credits"] [data-note]').value`),
    '核对出处')
})
