import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Tarifas',
  icon: 'ticket',
  category: 'Magnesia',
  fields: {
    title: fields.text({ label: 'Título' }),
    groups: fields.list({
      label: 'Grupos',
      itemLabelField: 'name',
      fields: {
        name: fields.text({ label: 'Nombre del grupo' }),
        items: fields.list({
          label: 'Precios',
          itemLabelField: 'name',
          fields: {
            name: fields.text({ label: 'Concepto', width: 'half' }),
            price: fields.text({ label: 'Precio', width: 'half', placeholder: '12 €' }),
            detail: fields.text({ label: 'Detalle', required: false, defaultValue: '' }),
          },
        }),
      },
    }),
    note: fields.textarea({ label: 'Letra pequeña', required: false, defaultValue: '' }),
  },
});
