import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Texto',
  icon: 'align-left',
  category: 'Texto',
  fields: {
    content: fields.richtext({
      label: 'Texto',
      defaultValue: '<p>Escribe aquí. Puedes usar negrita, listas y enlaces.</p>',
    }),
    size: fields.select({
      label: 'Tamaño',
      display: 'buttons',
      defaultValue: 'normal',
      tab: 'style',
      options: [
        { label: 'Pequeño', value: 'small' },
        { label: 'Normal', value: 'normal' },
        { label: 'Grande', value: 'large' },
      ],
    }),
  },
});
