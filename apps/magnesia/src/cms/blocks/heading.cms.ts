import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Título',
  icon: 'heading',
  category: 'Texto',
  fields: {
    text: fields.text({ label: 'Texto', defaultValue: 'Escribe un título' }),
    level: fields.select({
      label: 'Importancia',
      description: 'Ordena la página para Google y los lectores de pantalla.',
      defaultValue: 'h2',
      width: 'half',
      options: [
        { label: 'Principal de la página', value: 'h1' },
        { label: 'Sección', value: 'h2' },
        { label: 'Apartado', value: 'h3' },
      ],
    }),
    size: fields.select({
      label: 'Tamaño',
      defaultValue: 'large',
      width: 'half',
      options: [
        { label: 'Enorme', value: 'huge' },
        { label: 'Grande', value: 'large' },
        { label: 'Mediano', value: 'medium' },
        { label: 'Pequeño', value: 'small' },
      ],
    }),
  },
});
