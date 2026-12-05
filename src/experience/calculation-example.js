// Minimal fixture fragment: host injects read-only $derived_total, no state declaration for it.
export const calculationExample = {
  calculations: [
    {
      id: 'total',
      inputs: ['quantity', 'unitPrice'],
      source:
        '({quantity,unitPrice}) => quantity === null || unitPrice === null ? null : quantity * unitPrice',
      output: { type: 'number', nullable: true, unit: 'USD' },
    },
  ],
  stateSchema: {
    version: 1,
    fields: [
      {
        id: 'quantity',
        scope: 'view',
        type: 'number',
        nullable: true,
        initial: 4,
        meaning: 'Requested count',
      },
      {
        id: 'unitPrice',
        scope: 'view',
        type: 'number',
        nullable: true,
        initial: 780,
        meaning: 'Known unit price',
        unit: 'USD per item',
      },
    ],
  },
  program:
    'result = Text($derived_total == null ? "Quote needed" : "Total: " + $derived_total)\nroot = Col([result])',
}
