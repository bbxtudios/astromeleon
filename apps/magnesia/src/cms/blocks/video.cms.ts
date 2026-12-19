import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Vídeo',
  icon: 'video',
  category: 'Imágenes y vídeo',
  fields: {
    url: fields.text({
      label: 'Dirección del vídeo',
      placeholder: 'https://www.youtube.com/watch?v=…',
      description: 'YouTube, Vimeo o un archivo .mp4 de tu biblioteca.',
      required: false,
      defaultValue: '',
    }),
    title: fields.text({ label: 'De qué trata', required: false, defaultValue: '' }),
  },
});
