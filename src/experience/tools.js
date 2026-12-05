export const describeOperationTool = 'describe_operation'
export function experienceToolName(operation) {
  return operation === 'experience-capture'
    ? 'workpane_capture_preview'
    : 'workpane_' + operation.replaceAll('-', '_')
}
