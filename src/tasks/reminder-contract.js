import { z } from 'zod'
import { notificationSchedule, reminderControl, reminderWrite } from './inputs.js'

const query = z.object({ operation: z.enum(['reminder-save', 'notification-schedule']) }).strict()
const exampleSchedule = {
  title: 'Review plans',
  level: 'information',
  when: { local: '2030-03-04T11:00', zone: 'America/Los_Angeles' },
}
const requestId = 'e311c94c-ab5c-4f92-a7d0-63dea5904fa1'
const id = '0329cf81-8ad0-4b83-8c9f-34efec23bf3f'

export function reminderContract(raw) {
  const { operation } = query.parse(raw)
  const linked = operation === 'reminder-save'
  const save = z.toJSONSchema(linked ? reminderWrite : notificationSchedule, { io: 'input' })
  save.dependentRequired = { id: ['expectedVersion'], expectedVersion: ['id'] }
  const { $schema, ...fields } = save
  const { $schema: _controlDialect, ...control } = z.toJSONSchema(reminderControl, { io: 'input' })
  const example = { requestId, ...(linked ? { taskId: id } : {}), schedule: exampleSchedule }
  return {
    operation,
    inputSchema: linked ? { $schema, oneOf: [fields, control] } : save,
    examples: [
      {
        label: linked ? 'One-time linked reminder' : 'One-time standalone notification',
        input: example,
      },
      ...(linked
        ? [
            {
              label: 'Weekly Monday and Wednesday',
              input: {
                ...example,
                schedule: {
                  ...exampleSchedule,
                  recurrence: { frequency: 'weekly', weekdays: [1, 3] },
                },
              },
            },
            {
              label: 'Pause a repeating reminder',
              input: { requestId, id, expectedVersion: 1, action: 'pause' },
            },
          ]
        : []),
    ],
    notes: [
      'Example IDs and times are placeholders. Use a new requestId per command and reuse it only for an identical retry.',
      'For a new one-time reminder omit recurrence or use null. When editing, omit recurrence to keep it and use null to clear it.',
      'Put title, body, level and when inside schedule. Supply when.local without an offset and when.zone as an IANA timezone.',
      linked
        ? 'A taskId links the reminder. Use taskId:null for standalone.'
        : 'This operation creates standalone notifications. To link a task, use reminder-save with taskId.',
    ],
  }
}
