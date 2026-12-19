import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Sección',
  icon: 'section',
  category: 'Estructura',
  description: 'Franja de la página donde se colocan otros bloques.',
  fields: {
    content: fields.blocks({ label: 'Contenido' }),
    width: fields.select({
      label: 'Ancho',
      display: 'buttons',
      defaultValue: 'normal',
      tab: 'style',
      options: [
        { label: 'Texto', value: 'narrow' },
        { label: 'Normal', value: 'normal' },
        { label: 'Todo', value: 'full' },
      ],
    }),
    space: fields.select({
      label: 'Espacio arriba y abajo',
      display: 'buttons',
      defaultValue: 'normal',
      tab: 'style',
      options: [
        { label: 'Nada', value: 'none' },
        { label: 'Poco', value: 'small' },
        { label: 'Normal', value: 'normal' },
        { label: 'Mucho', value: 'large' },
      ],
    }),
  },
});
