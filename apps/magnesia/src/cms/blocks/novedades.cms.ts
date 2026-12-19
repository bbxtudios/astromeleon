import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Últimos bloques',
  icon: 'list',
  category: 'Magnesia',
  description: 'Se actualiza sola cuando montáis algo nuevo.',
  initialData: { link: { label: 'Ver toda la pared', url: '/bloques' } },
  fields: {
    title: fields.text({ label: 'Título' }),
    text: fields.textarea({ label: 'Texto' }),
    link: fields.link({ label: 'Enlace' }),
    amount: fields.number({
      label: 'Cuántos enseñar',
      display: 'slider',
      min: 3,
      max: 12,
      defaultValue: 6,
    }),
  },
});
