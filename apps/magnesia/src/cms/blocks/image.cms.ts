import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Imagen',
  icon: 'image',
  category: 'Imágenes y vídeo',
  fields: {
    src: fields.image({ label: 'Imagen', required: false, defaultValue: '' }),
    alt: fields.text({
      label: 'Descripción',
      description: 'Lo que se ve, para quien no puede verla y para Google.',
      required: false,
      defaultValue: '',
    }),
    caption: fields.text({ label: 'Pie de foto', required: false, defaultValue: '' }),
    ratio: fields.select({
      label: 'Proporción',
      defaultValue: 'auto',
      tab: 'style',
      options: [
        { label: 'La de la foto', value: 'auto' },
        { label: 'Panorámica 16:9', value: 'wide' },
        { label: 'Clásica 4:3', value: 'classic' },
        { label: 'Cuadrada', value: 'square' },
        { label: 'Vertical 3:4', value: 'portrait' },
      ],
    }),
  },
});
