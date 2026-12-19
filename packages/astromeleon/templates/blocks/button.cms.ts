import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Botón',
  icon: 'button',
  category: 'Texto',
  initialData: { link: { label: 'Saber más', url: '/' } },
  fields: {
    link: fields.link({ label: 'Botón' }),
    variant: fields.select({
      label: 'Aspecto',
      display: 'buttons',
      defaultValue: 'solid',
      tab: 'style',
      options: [
        { label: 'Relleno', value: 'solid' },
        { label: 'Borde', value: 'outline' },
        { label: 'Solo texto', value: 'text' },
      ],
    }),
  },
});
