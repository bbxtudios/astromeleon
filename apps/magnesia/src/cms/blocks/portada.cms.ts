import { defineBlock, fields } from 'astromeleon';
import { SECTORS } from '../../lib/wall';

export default defineBlock({
  label: 'Portada con la pared',
  icon: 'mountain',
  category: 'Magnesia',
  maxPerPage: 1,
  description: 'Enseña un sector real, con los bloques que hay montados.',
  fields: {
    title: fields.text({ label: 'Titular', maxLength: 60 }),
    text: fields.textarea({ label: 'Texto' }),
    link: fields.link({ label: 'Botón' }),
    sector: fields.select({
      label: 'Sector',
      defaultValue: 'desplome',
      width: 'half',
      options: Object.entries(SECTORS).map(([value, label]) => ({ value, label })),
    }),
    featured: fields.reference({
      label: 'Bloque encendido',
      description: 'Tiene que ser del sector elegido.',
      collection: 'bloques',
      required: false,
      width: 'half',
    }),
  },
});
