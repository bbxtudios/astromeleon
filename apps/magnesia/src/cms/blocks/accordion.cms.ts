import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Preguntas',
  icon: 'accordion',
  category: 'Texto',
  description: 'Preguntas que se despliegan al pulsarlas.',
  initialData: {
    items: [{ title: '¿Primera pregunta?', content: '<p>Aquí va la respuesta.</p>' }],
  },
  fields: {
    items: fields.list({
      label: 'Preguntas',
      itemLabelField: 'title',
      fields: {
        title: fields.text({ label: 'Pregunta' }),
        content: fields.richtext({ label: 'Respuesta' }),
      },
    }),
  },
});
