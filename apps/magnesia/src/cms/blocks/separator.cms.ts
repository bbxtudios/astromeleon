import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Separador',
  icon: 'separator',
  category: 'Estructura',
  styleControls: false,
  fields: {
    space: fields.number({
      label: 'Espacio',
      display: 'slider',
      min: 0,
      max: 200,
      step: 4,
      unit: 'px',
      defaultValue: 48,
    }),
    line: fields.boolean({ label: 'Con línea', defaultValue: true }),
  },
});
