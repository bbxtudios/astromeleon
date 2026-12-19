import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Galería',
  icon: 'gallery',
  category: 'Imágenes y vídeo',
  fields: {
    images: fields.gallery({ label: 'Imágenes' }),
    columns: fields.number({
      label: 'Columnas',
      display: 'slider',
      min: 2,
      max: 5,
      defaultValue: 3,
      tab: 'style',
    }),
  },
});
