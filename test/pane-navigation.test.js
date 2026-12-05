import assert from 'node:assert/strict'
import { test } from 'node:test'
import { openPaneReference, returnFromPane } from '../web/pane-navigation.js'

function emptyLayout() {
  return {
    panes: [{ id: 'left', rev: '1' }, null],
    spaces: [null, null],
    trails: [[], []],
    split: true,
    ratio: 55,
  }
}

test('pane history retains workspace, revision and exact previous visit', () => {
  const layout = emptyLayout()
  const selected = { id: 'other', rev: '1', follow: false }
  const open = (state, reference, workspaceId = 'secondary') =>
    openPaneReference(state, {
      index: 1,
      fallbackWorkspaceId: 'primary',
      reference,
      workspaceId,
      createVisitId: () => 'new-visit',
    })
  const second = open(layout, selected)
  assert.equal(second.panes[0], layout.panes[0])
  assert.equal(second.trails[0], layout.trails[0])
  assert.equal(second.ratio, layout.ratio)
  assert.deepEqual(second.panes[1], { ...selected, visit: 'new-visit' })
  assert.equal(open(second, selected), second)
  const fixed = open(second, { ...selected, rev: '2' }, 'third')
  const back = returnFromPane(fixed, 1)
  assert.equal(back.panes[1], second.panes[1])
  assert.equal(back.spaces[1], 'secondary')
  assert.deepEqual(returnFromPane(back, 1).panes, layout.panes)
  assert.equal(returnFromPane(back, 1).spaces[1], 'primary')
  assert.equal(returnFromPane(layout, 1), layout)
})

test('one pane records the latest forty prior locations', () => {
  let layout = emptyLayout()
  for (let index = 0; index < 45; index++) {
    layout = openPaneReference(layout, {
      index: 1,
      fallbackWorkspaceId: 'primary',
      reference: { id: 'document', rev: String(index) },
      createVisitId: () => 'visit-' + index,
    })
  }
  assert.equal(layout.trails[1].length, 40)
  assert.equal(layout.trails[1][0].reference.rev, '4')
  assert.equal(layout.trails[1].at(-1).reference.rev, '43')
  assert.deepEqual(layout.trails[0], [])
})
