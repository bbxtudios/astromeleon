import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Columnas',
  icon: 'columns',
  category: 'Estructura',
  description: 'Varios huecos uno al lado del otro. En el móvil se apilan.',
  initialData: { columns: [{ content: [] }, { content: [] }] },
  presets: [
    { id: 'two', label: '2', description: 'Dos iguales', data: { columns: [{ content: [] }, { content: [] }] } },
    {
      id: 'three',
      label: '3',
      description: 'Tres iguales',
      data: { columns: [{ content: [] }, { content: [] }, { content: [] }] },
    },
    {
      id: 'wide-first',
      label: 'Ancha + estrecha',
      data: { columns: [{ content: [] }, { content: [] }], layout: 'first' },
    },
    {
      id: 'wide-last',
      label: 'Estrecha + ancha',
      data: { columns: [{ content: [] }, { content: [] }], layout: 'last' },
    },
  ],
  fields: {
    columns: fields.list({
      label: 'Columnas',
      fields: { content: fields.blocks({ label: 'Columna' }) },
    }),
    layout: fields.select({
      label: 'Reparto',
      display: 'buttons',
      defaultValue: 'equal',
      tab: 'style',
      options: [
        { label: 'Iguales', value: 'equal' },
        { label: 'Primera más ancha', value: 'first' },
        { label: 'Última más ancha', value: 'last' },
      ],
    }),
    gap: fields.number({
      label: 'Separación',
      display: 'slider',
      min: 0,
      max: 96,
      step: 4,
      unit: 'px',
      defaultValue: 32,
      tab: 'style',
    }),
    center: fields.boolean({ label: 'Centrar en vertical', defaultValue: false, tab: 'style' }),
  },
});
