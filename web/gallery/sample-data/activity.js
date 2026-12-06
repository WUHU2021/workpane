const hour = 3600000
const taskRows = [
  [
    'transfers',
    'travel',
    'Choose the Banff shuttle',
    'Compare Calgary transfers after allowing time to collect bags.',
    'waiting_user',
    'high',
  ],
  [
    'rent',
    'rentals',
    'Reconcile the Halifax deposit',
    'Match the CAD 1,840 transfer against the ledger before recording receipt.',
    'open',
    'high',
  ],
  [
    'keys',
    'rentals',
    'Prepare the Ottawa key handoff',
    'Review the checklist and confirm the meter readings.',
    'in_progress',
  ],
  [
    'reading',
    'tutorial',
    'Trace the cross-attention connection',
    'In split view, compare the reading notes with the interaction.',
  ],
  [
    'goldenTerms',
    'travel',
    'Verify the Golden cancellation cutoff',
    'Check the exact local time in the lodge cancellation preview.',
    'waiting_external',
  ],
  [
    'goldenDrive',
    'travel',
    'Confirm the Golden car and key pickup',
    'Verify snow tires, road conditions and after-hours pickup.',
    'open',
  ],
  [
    'snowCoverage',
    'travel',
    'Confirm Big White work coverage',
    'Get a confirmed shift swap before reserving rooms.',
    'waiting_external',
  ],
  [
    'europeRail',
    'travel',
    'Check both European transfer margins',
    'Use actual rail timetables and verify airport boarding cutoff.',
    'open',
  ],
  [
    'koreaReturn',
    'travel',
    'Compare the Busan return fares',
    'Add the extra night and compare connection risk before booking.',
    'open',
  ],
  [
    'fernieRefund',
    'travel',
    'Verify the Fernie bank refund',
    'Match the card, date and amount to the lodging refund.',
    'waiting_external',
  ],
  [
    'windows',
    'rentals',
    'Finish the last blind and safety check',
    'Confirm measurements and combine work into one visit.',
    'in_progress',
    'high',
  ],
  [
    'water',
    'rentals',
    'Reconcile the Harbour View water statement',
    'Check the usage period and the shared-service split.',
    'open',
  ],
  [
    'power',
    'rentals',
    'Confirm the tenant outlet test',
    'The electrician has reported completion. Tenant verification is pending.',
    'waiting_external',
  ],
  [
    'smallRepair',
    'rentals',
    'Confirm the three small repair items',
    'Separate the thermostat cover, tap washer and cabinet latch.',
    'open',
  ],
  [
    'lease',
    'rentals',
    'Verify the Unit 1 signed renewal',
    'Compare the lease schedule, unit and parking addendum.',
    'waiting_external',
  ],
  [
    'clean',
    'rentals',
    'Complete the move-in clean and inspection',
    'Document the condition and photograph the meter before handover.',
    'open',
  ],
  [
    'utilities',
    'rentals',
    'Send the verified utility checklist',
    'Confirm each provider before sending opening instructions.',
    'in_progress',
  ],
  [
    'move',
    'rentals',
    'Confirm the actual move-in day',
    'Coordinate the crew and written agreement if the move is early.',
    'waiting_external',
  ],
  [
    'firstRent',
    'rentals',
    'Verify first rent in the bank',
    'Reconcile the prorated amount against the signed schedule.',
    'open',
  ],
]
const planRows = [
  [51, 'travel', 'transfers', 'Check the Banff shuttle window', 2, 'time_sensitive'],
  [52, 'rentals', null, 'Review the Ottawa handoff checklist', 30],
]
const noticeRows = [
  [
    53,
    'rentals',
    'Repair estimate ready to review',
    'The Harbour View estimate includes labor, materials and tax.',
    'normal',
    0.3,
    false,
  ],
  [
    54,
    'travel',
    'Travel documents organized',
    'One itinerary and a connection diagram are available.',
    'information',
    1,
    false,
  ],
  [
    55,
    'tutorial',
    'Tutorial materials added',
    'The reading note and a short video are ready.',
    'information',
    26,
    true,
  ],
]

const wallTime = (value) => ({ local: new Date(value).toISOString().slice(0, 16), zone: 'UTC' })

function taskRecord(
  [task, workspace, title, description, state = 'open', priority = 'normal'],
  now,
  { taskIds, spaces },
  copy,
) {
  const transfer = task === 'transfers'
  const soon = now + 2 * hour
  return {
    id: taskIds[task],
    workspaceId: spaces[workspace],
    title: copy(title),
    description: copy(description),
    state,
    priority,
    version: 1,
    commentCount: 0,
    reminderCount: transfer ? 1 : 0,
    references: [],
    due: transfer ? { type: 'time', when: wallTime(soon) } : null,
    dueAt: transfer ? soon : null,
    deferred: null,
    createdAt: now - hour * 50,
    updatedAt: now - hour,
    assignee: null,
  }
}

function scheduledPlan(
  [number, workspace, task, title, fromNow, level = 'normal'],
  now,
  { id, spaces, taskIds },
  copy,
) {
  const scheduledAt = now + fromNow * hour
  const expiresAt = scheduledAt + 4 * hour
  return {
    id: id(number),
    workspaceId: spaces[workspace],
    taskId: taskIds[task] ?? null,
    version: 1,
    state: 'active',
    runState: 'scheduled',
    scheduledAt,
    expiresAt,
    schedule: {
      title: copy(title),
      body: copy('An example reminder in the Gallery.'),
      level,
      when: wallTime(scheduledAt),
    },
    nextOccurrence: { id: id(number + 100), scheduledAt, expiresAt },
  }
}

function notice(
  [number, workspace, title, body, level, hoursAgo, wasRead],
  now,
  { id, spaces },
  copy,
) {
  const scheduledAt = now - hoursAgo * hour
  return {
    id: id(number),
    workspaceId: spaces[workspace],
    title: copy(title),
    body: copy(body),
    level,
    taskId: null,
    scheduledAt,
    createdAt: scheduledAt,
    expiresAt: scheduledAt + 24 * hour,
    openedAt: wasRead ? scheduledAt + hour : null,
    acknowledgedAt: null,
    attempts: [],
    deliveryLog: [],
  }
}

export function createDemoActivity(ids, now, copy) {
  return {
    tasks: taskRows.map((row) => taskRecord(row, now, ids, copy)),
    plans: planRows.map((row) => scheduledPlan(row, now, ids, copy)),
    notices: noticeRows.map((row) => notice(row, now, ids, copy)),
  }
}
