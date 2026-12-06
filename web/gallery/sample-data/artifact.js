export function artifact(title, program, options = {}) {
  return {
    format: 'workpane.experience/1',
    runtime: 'workpane-openui/1.2.1-wp7',
    catalog: 'workpane.experience-catalog/4',
    metadata: { title },
    program: [
      program.trim(),
      ...(options.fields ?? []).map(
        ({ id, initial }) => '$' + id + ' = ' + JSON.stringify(initial),
      ),
    ].join('\n'),
    stateSchema: { version: 1, fields: options.fields ?? [] },
    calculations: options.calculations ?? [],
    sources: options.sources ?? [],
    assets: options.assets ?? [],
    actions: options.actions ?? [],
    designBrief: options.brief,
  }
}

export const choice = (id, initial, values, meaning) => ({
  id,
  initial,
  values,
  meaning,
  type: 'enum',
  scope: 'view',
  nullable: false,
})

export const taskSource = (id, taskId) => ({ id, taskId, type: 'task' })
export const navigate = (id, contentId) => ({ id, contentId, type: 'content.navigate' })
export const openAsset = (id, assetId) => ({ id, assetId, type: 'asset.open' })
