import { defineCmsConfig, fields } from 'astromeleon';

export default defineCmsConfig({
  siteName: 'Nova Studio Digital',
  mediaDir: 'public/uploads',
  mediaPublicPath: '/uploads',
  adminPath: '/admin',

  globals: {
    settings: {
      label: 'Ajustes Generales',
      path: 'src/data/cms/globals/settings.json',
      fields: {
        siteName: fields.text({
          label: 'Nombre del sitio',
          required: true,
        }),
        tagline: fields.text({
          label: 'Eslogan corto',
          required: false,
          defaultValue: 'Estudio creativo y tecnología Edge',
        }),
        logo: fields.image({
          label: 'Logotipo',
          required: true,
        }),
        primaryColor: fields.color({
          label: 'Color primario de marca',
          cssVar: '--color-primary',
          defaultValue: '#0ea5e9',
        }),
        accentColor: fields.color({
          label: 'Color de acento',
          cssVar: '--color-accent',
          defaultValue: '#38bdf8',
        }),
        backgroundColor: fields.color({
          label: 'Color de fondo global',
          cssVar: '--color-bg',
          defaultValue: '#020617',
        }),
        seo: fields.group({
          label: 'SEO Global por defecto',
          fields: {
            defaultTitle: fields.text({ label: 'Título SEO por defecto' }),
            defaultDescription: fields.textarea({ label: 'Descripción SEO por defecto' }),
          },
        }),
        footerText: fields.text({
          label: 'Texto de pie de página',
        }),
        socialLinks: fields.list({
          label: 'Redes sociales',
          itemLabelField: 'platform',
          fields: {
            platform: fields.text({ label: 'Plataforma' }),
            url: fields.text({ label: 'URL del perfil' }),
          },
        }),
      },
    },

    navigation: {
      label: 'Navegación Principal',
      path: 'src/data/cms/globals/navigation.json',
      fields: {
        items: fields.list({
          label: 'Enlaces del menú',
          itemLabelField: 'label',
          fields: {
            label: fields.text({ label: 'Etiqueta' }),
            url: fields.text({ label: 'Ruta o URL' }),
          },
        }),
        cta: fields.link({
          label: 'Botón destacado de cabecera',
        }),
      },
    },
  },

  blocks: {
    hero: {
      label: 'Portada Hero',
      icon: 'sparkles',
      description: 'Cabecera principal con titular de impacto, llamada a la acción e ilustración.',
      fields: {
        eyebrow: fields.text({ label: 'Etiqueta superior', required: false, defaultValue: '' }),
        headline: fields.text({ label: 'Titular principal' }),
        subheadline: fields.textarea({ label: 'Subtítulo descriptivo' }),
        ctaLabel: fields.text({ label: 'Texto botón principal' }),
        ctaUrl: fields.text({ label: 'URL botón principal' }),
        secondaryCtaLabel: fields.text({
          label: 'Texto botón secundario',
          required: false,
          defaultValue: '',
        }),
        secondaryCtaUrl: fields.text({
          label: 'URL botón secundario',
          required: false,
          defaultValue: '',
        }),
        image: fields.image({ label: 'Imagen destacada', required: false, defaultValue: '' }),
      },
    },

    features: {
      label: 'Cuadrícula de Características',
      icon: 'grid',
      description: 'Sección de ventajas o servicios distribuidos en tarjetas.',
      fields: {
        badge: fields.text({ label: 'Insignia de sección', required: false, defaultValue: '' }),
        title: fields.text({ label: 'Título de sección' }),
        subtitle: fields.textarea({
          label: 'Subtítulo de sección',
          required: false,
          defaultValue: '',
        }),
        columns: fields.select({
          label: 'Columnas en escritorio',
          defaultValue: '3',
          options: [
            { label: '2 columnas', value: '2' },
            { label: '3 columnas', value: '3' },
          ],
        }),
        items: fields.list({
          label: 'Tarjetas de características',
          itemLabelField: 'title',
          fields: {
            icon: fields.text({ label: 'Icono o emoji', defaultValue: '⚡' }),
            title: fields.text({ label: 'Título' }),
            description: fields.textarea({ label: 'Descripción' }),
          },
        }),
      },
    },

    pricing: {
      label: 'Tabla de Precios',
      icon: 'credit-card',
      description: 'Comparativa clara de planes y tarifas.',
      fields: {
        title: fields.text({ label: 'Título' }),
        subtitle: fields.textarea({ label: 'Subtítulo', required: false, defaultValue: '' }),
        plans: fields.list({
          label: 'Planes',
          itemLabelField: 'name',
          fields: {
            name: fields.text({ label: 'Nombre del plan' }),
            price: fields.text({ label: 'Precio (ej. 29€)' }),
            period: fields.text({ label: 'Periodo (ej. /mes)', defaultValue: '/mes' }),
            description: fields.textarea({ label: 'Resumen del plan' }),
            featured: fields.boolean({ label: 'Plan destacado', defaultValue: false }),
            featuresList: fields.textarea({
              label: 'Incluye (una característica por línea)',
            }),
            ctaLabel: fields.text({ label: 'Texto del botón' }),
            ctaUrl: fields.text({ label: 'URL del botón' }),
          },
        }),
      },
    },

    cta: {
      label: 'Llamada a la Acción (CTA)',
      icon: 'rocket',
      description: 'Banner final de conversión.',
      fields: {
        headline: fields.text({ label: 'Titular' }),
        description: fields.textarea({ label: 'Texto de apoyo' }),
        buttonLabel: fields.text({ label: 'Texto del botón' }),
        buttonUrl: fields.text({ label: 'Enlace del botón' }),
        variant: fields.select({
          label: 'Estilo visual',
          defaultValue: 'gradient',
          options: [
            { label: 'Degradado de marca', value: 'gradient' },
            { label: 'Superficie sutil', value: 'subtle' },
          ],
        }),
      },
    },
  },

  pages: {
    home: {
      label: 'Inicio',
      path: 'src/data/cms/pages/home.json',
      previewPath: '/',
    },
    about: {
      label: 'Sobre Nosotros',
      path: 'src/data/cms/pages/about.json',
      previewPath: '/about',
      allowedBlocks: ['hero', 'features', 'cta'],
    },
  },

  collections: {
    blog: {
      label: 'Artículos del Blog',
      directory: 'src/content/blog',
      format: 'mdx',
      slugField: 'title',
      previewPathPrefix: '/blog',
      fields: {
        title: fields.text({ label: 'Título del artículo' }),
        excerpt: fields.textarea({ label: 'Resumen corto' }),
        publishedAt: fields.text({ label: 'Fecha de publicación (YYYY-MM-DD)' }),
        author: fields.text({ label: 'Autor', defaultValue: 'Equipo Nova' }),
        category: fields.select({
          label: 'Categoría',
          defaultValue: 'arquitectura',
          options: [
            { label: 'Arquitectura', value: 'arquitectura' },
            { label: 'Diseño', value: 'diseno' },
            { label: 'Rendimiento', value: 'rendimiento' },
          ],
        }),
        coverImage: fields.image({
          label: 'Imagen de portada',
          required: false,
          defaultValue: '/uploads/hero-preview.svg',
        }),
        featured: fields.boolean({
          label: 'Artículo destacado',
          defaultValue: false,
        }),
      },
    },
  },
});
