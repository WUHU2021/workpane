const PANE_HISTORY_LIMIT = 40

function replacePaneEntry(layout, index, { workspaceId, reference, trail }) {
  const panes = [...layout.panes]
  const spaces = [...layout.spaces]
  const trails = [...layout.trails]
  panes[index] = reference
  spaces[index] = workspaceId
  trails[index] = trail
  return { ...layout, panes, spaces, trails }
}

function samePaneReference(left, right) {
  return left?.id === right?.id && left?.rev === right?.rev && left?.follow === right?.follow
}

/** Change just one pane, preserving the persisted layout's parallel-array shape. */
export function openPaneReference(
  layout,
  { index, reference, workspaceId, fallbackWorkspaceId, createVisitId },
) {
  const previousWorkspaceId = layout.spaces[index] || fallbackWorkspaceId
  const nextWorkspaceId = workspaceId || previousWorkspaceId
  const previousReference = layout.panes[index]
  const sameWorkspace = nextWorkspaceId === previousWorkspaceId
  if (sameWorkspace && samePaneReference(reference, previousReference)) {
    return layout
  }

  let trail = layout.trails[index]
  if (previousReference || !sameWorkspace) {
    trail = [
      ...trail.slice(-(PANE_HISTORY_LIMIT - 1)),
      { workspaceId: previousWorkspaceId, reference: previousReference },
    ]
  }
  return replacePaneEntry(layout, index, {
    workspaceId: nextWorkspaceId,
    reference: reference && { ...reference, visit: createVisitId() },
    trail,
  })
}

export function returnFromPane(layout, index) {
  const trail = layout.trails[index]
  const previous = trail.at(-1)
  if (!previous) {
    return layout
  }
  return replacePaneEntry(layout, index, { ...previous, trail: trail.slice(0, -1) })
}
