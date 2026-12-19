import { defineBlock, fields } from 'astromeleon';
import { CIRCUITS } from '../../lib/wall';

export default defineBlock({
  label: 'Escalera de grados',
  icon: 'chart',
  category: 'Magnesia',
  maxPerPage: 1,
  description: 'Los colores de la sala, de fácil a difícil. Cuenta sola los bloques de cada uno.',
  fields: {
    title: fields.text({ label: 'Título' }),
    text: fields.textarea({ label: 'Texto' }),
    levels: fields.list({
      label: 'Colores',
      itemLabelField: 'who',
      fields: {
        circuit: fields.select({
          label: 'Color',
          options: Object.entries(CIRCUITS).map(([value, { label }]) => ({ value, label })),
        }),
        who: fields.text({ label: 'Para quién es' }),
      },
    }),
  },
});
