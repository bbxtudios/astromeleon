import { defineCmsConfig } from 'astromeleon';

/**
 * Qué puede editar el cliente en el panel. Guía completa: node_modules/astromeleon/llms.txt
 *
 * Los bloques van en `blocks/<tipo>.cms.ts` y se detectan solos, igual que `widgets/`,
 * `panels/`, `extensions/` y `admin.css`.
 */
export default defineCmsConfig({
  siteName: '__SITE__',
  adminPath: '__ADMIN__', // dirección del panel

  // Datos comunes a toda la web: contacto, menú, colores...
  globals: {},

  // Páginas que ya existen. `path` es el JSON que importa su archivo .astro.
  pages: {},

  // Carpetas de Markdown o JSON: blog, equipo, productos...
  collections: {},
__DYNAMIC__
  admin: {
    brand: { name: '__SITE__' },
  },
});
