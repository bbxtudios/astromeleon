import { defineBlock, fields } from 'astromeleon';

export default defineBlock({
  label: 'Cita',
  icon: 'quote',
  category: 'Texto',
  fields: {
    text: fields.textarea({ label: 'Cita', defaultValue: 'Lo que dijo alguien sobre ti.' }),
    author: fields.text({ label: 'Quién lo dijo', required: false, defaultValue: '' }),
    role: fields.text({ label: 'Cargo o contexto', required: false, defaultValue: '' }),
  },
});
