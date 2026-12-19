import { defineCmsConfig, fields } from 'astromeleon';
import { CIRCUITS, SECTORS } from '../lib/wall';

export default defineCmsConfig({
  siteName: 'Magnesia',

  globals: {
    settings: {
      label: 'Datos de la sala',
      icon: 'clock',
      path: 'src/data/settings.json',
      fields: {
        name: fields.text({ label: 'Nombre' }),
        description: fields.textarea({ label: 'Descripción en Google' }),
        address: fields.text({ label: 'Dirección' }),
        phone: fields.text({ label: 'Teléfono', width: 'half' }),
        email: fields.text({ label: 'Correo', width: 'half' }),
        hours: fields.list({
          label: 'Horario',
          itemLabelField: 'days',
          fields: {
            days: fields.text({ label: 'Días', width: 'half' }),
            time: fields.text({ label: 'Horas', width: 'half' }),
          },
        }),
        menu: fields.list({
          label: 'Menú',
          fields: { link: fields.link({ label: 'Enlace' }) },
        }),
      },
    },
  },

  pages: {
    home: {
      label: 'Portada',
      path: 'src/data/home.json',
      previewPath: '/',
      icon: 'home',
      description: 'Lo primero que ve quien busca la sala',
    },
  },
  dynamicPages: {
    label: 'Páginas',
    directory: 'src/data/pages',
    initialBlocks: [{ type: 'section' }],
  },

  collections: {
    bloques: {
      label: 'Bloques de la pared',
      singular: 'Bloque',
      icon: 'mountain',
      directory: 'src/data/bloques',
      format: 'json',
      slugField: 'name',
      previewPathPrefix: '/bloques',
      hideBody: true,
      fields: {
        name: fields.text({ label: 'Nombre' }),
        holds: fields.custom({
          label: 'Presas',
          widget: 'pared',
          defaultValue: [],
        }),
        circuit: fields.select({
          label: 'Color',
          defaultValue: 'amarillo',
          width: 'half',
          options: Object.entries(CIRCUITS).map(([value, { label, grade }]) => ({
            value,
            label: `${label} (${grade})`,
          })),
        }),
        sector: fields.select({
          label: 'Sector',
          defaultValue: 'desplome',
          width: 'half',
          options: Object.entries(SECTORS).map(([value, label]) => ({ value, label })),
        }),
        setter: fields.text({ label: 'Lo montó', width: 'half' }),
        date: fields.date({ label: 'Fecha', width: 'half' }),
        notes: fields.textarea({ label: 'Pista', required: false, defaultValue: '' }),
        active: fields.boolean({ label: 'Está en la pared', defaultValue: true }),
      },
    },
  },

  admin: {
    brand: { name: 'Magnesia', tagline: 'Panel de la sala' },
    appearance: 'light',
    theme: {
      font: '"Instrument Sans Variable", system-ui, sans-serif',
      headingFont: '"Instrument Sans Variable", system-ui, sans-serif',
      radius: 10,
      light: {
        accent: '#2f55c8',
        accentText: '#ffffff',
        background: '#e9edf7',
        surface: '#ffffff',
        surfaceRaised: '#dfe5f4',
        text: '#141a3a',
        textMuted: '#525a80',
        border: '#cbd3e8',
      },
      dark: {
        accent: '#ffc81f',
        accentText: '#141a3a',
        background: '#10152f',
        surface: '#1a2145',
        surfaceRaised: '#28305c',
        text: '#f2f4fa',
        textMuted: '#a9b2d6',
        border: '#353e70',
      },
    },
    nav: [
      { items: ['home', 'panel:rotacion', 'collection:bloques'] },
      { label: 'La web', items: ['page:home', 'pages', 'media', 'global:settings'] },
    ],
    dashboard: {
      title: 'Hola, equipo',
      message: 'Lo que montéis aquí es lo que se ve en la portada.',
      shortcuts: [
        {
          label: 'Montar un bloque',
          description: 'Coloca las presas sobre la pared',
          icon: 'mountain',
          target: 'collection:bloques',
        },
        {
          label: 'Rotación',
          description: 'Qué sector toca renovar',
          icon: 'refresh',
          target: 'panel:rotacion',
        },
        {
          label: 'Cambiar el horario',
          description: 'Festivos, verano y cierres',
          icon: 'clock',
          target: 'global:settings',
        },
      ],
    },
    palette: ['#2f55c8', '#141a3a', '#f2f4fa', ...Object.values(CIRCUITS).map(({ fill }) => fill)],
  },
});
