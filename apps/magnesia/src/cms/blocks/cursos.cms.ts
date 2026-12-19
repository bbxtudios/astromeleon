import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Cursos',
  icon: 'users',
  category: 'Magnesia',
  description: 'El primero de la lista sale destacado.',
  fields: {
    title: fields.text({ label: 'Título' }),
    text: fields.textarea({ label: 'Texto' }),
    items: fields.list({
      label: 'Cursos',
      itemLabelField: 'name',
      fields: {
        name: fields.text({ label: 'Nombre' }),
        when: fields.text({ label: 'Cuándo', width: 'half' }),
        price: fields.text({ label: 'Precio', width: 'half' }),
        text: fields.textarea({ label: 'Descripción' }),
        full: fields.boolean({ label: 'Completo', defaultValue: false }),
      },
    }),
  },
});
