# astromeleon

Panel visual estilo WordPress para cualquier web Astro. El cliente edita sobre su propia página,
añade bloques arrastrando y publica. No hay base de datos: el contenido son archivos JSON y Markdown
en tu repositorio.

- **Vista previa real.** Se edita la página de verdad, no una imitación en formularios.
- **Un panel distinto para cada web.** Marca, colores, menú, editores y pantallas propias, en archivos
  de la web y sin tocar el plugin.
- **Se puede quitar.** Ningún `.astro` importa `astromeleon`. Si lo desinstalas, la web compila y se ve
  igual; si lo reinstalas, el panel vuelve como estaba.

**Documentación:** [castellano](https://docs.bbxtudios.com/astromeleon/) ·
[English](https://docs.bbxtudios.com/en/astromeleon/)

Pensado para Astro 5, 6 y 7; probado a fondo con Astro 7.

> **English:** Astromeleon is a WordPress-style visual admin for any Astro site, with no database:
> content lives in your repository as JSON and Markdown. The admin interface and the command output are
> in Spanish for now.

## Empezar

```bash
npm install astromeleon
npx astromeleon init --pages
npx astro dev
```

Abre `http://localhost:4321/admin`. En local no pide contraseña y guarda en disco.

¿Prefieres otra dirección? Añade `--admin-path gestion`, o `--admin-path auto` para una al azar de 8
caracteres. Está explicado en [Dirección del panel](#dirección-del-panel).

`--pages` añade bloques básicos (sección, columnas, título, texto, botón, imagen, galería, preguntas,
vídeo, cita, separador) y permite crear páginas desde el panel. En una web que ya existe, usa
`npx astromeleon init` a secas y después `npx astromeleon scan`, que te dice qué textos conviene hacer
editables. Ninguno de los dos pisa archivos.

## Con un agente de IA

El flujo pensado: el agente construye la web completa y el cliente la edita después. `init` deja en
`AGENTS.md` una nota que le lleva a la guía del paquete, `node_modules/astromeleon/llms.txt`. Puedes
pedirle algo como:

> Diseña la web de una clínica veterinaria con Astro y Tailwind. Prepárala para astromeleon siguiendo su
> `llms.txt`, con un panel propio y un editor para el calendario de guardias.

El agente te preguntará dónde quieres abrir el panel: en `/admin`, en otra dirección o en una al azar.

## Dirección del panel

Los bots prueban `/admin` en todas las webs. Puedes poner el panel en otro sitio al instalarlo o después:

```bash
npx astromeleon admin-path gestion
npx astromeleon admin-path auto
```

`auto` genera una dirección al azar, como `/k7mxq2wd`. La API del panel cuelga de ella y las páginas
públicas no llevan ninguna pista: ni scripts, ni enlaces, ni entradas en el sitemap. Guárdala bien y no la
pongas en `robots.txt`, que es público. Reduce los intentos a ciegas, pero lo que protege el acceso es una
contraseña larga y única.

## Qué se puede editar

Se declara en `src/cms/cms.config.ts`:

```ts
import { defineCmsConfig, fields } from 'astromeleon';

export default defineCmsConfig({
  siteName: 'Mi web',
  globals: {
    contacto: {
      label: 'Contacto',
      path: 'src/data/contacto.json',
      fields: {
        telefono: fields.text({ label: 'Teléfono' }),
        horario: fields.textarea({ label: 'Horario' }),
      },
    },
  },
  pages: {
    home: { label: 'Inicio', path: 'src/data/home.json', previewPath: '/' },
  },
});
```

La web lee esos JSON con un `import` normal. Campos, bloques, widgets, pantallas propias y aspecto del
panel están explicados con ejemplos en
`node_modules/astromeleon/llms.txt`.

## Publicar la web

En producción, cada «Publicar» del cliente es un commit en GitHub, y tu alojamiento recompila la web.

1. Añade un adaptador de servidor: Cloudflare, Vercel, Netlify o Node. Las páginas siguen siendo
   estáticas; solo el panel usa el servidor.
2. En GitHub crea un token de acceso detallado (*fine-grained*) limitado a ese repositorio, con permiso
   **Contents: Read and write** y nada más.
3. Ejecuta `npx astromeleon hash` para generar la contraseña cifrada y el secreto de sesión.
4. Configura estas variables en tu alojamiento:

| Variable | Valor |
| --- | --- |
| `CMS_ADMIN_EMAIL` | Correo con el que entra el cliente |
| `CMS_ADMIN_PASSWORD` | Contraseña cifrada, de `hash` |
| `CMS_SESSION_SECRET` | Secreto de sesión, de `hash` |
| `CMS_GITHUB_TOKEN` | El token del paso 2 |
| `CMS_GITHUB_OWNER`, `CMS_GITHUB_REPO` | Dueño y nombre del repositorio |
| `CMS_GITHUB_BRANCH` | Rama; por defecto `main` |
| `CMS_GITHUB_ROOT` | Carpeta de la web, solo si es un monorepo |

Si dos personas tocan lo mismo, el panel avisa antes de sustituir nada.

### En Cloudflare Workers

Instala `@astrojs/cloudflare` en la versión que pida tu Astro y
`wrangler`, y añade el adaptador:

```js
export default defineConfig({
  adapter: cloudflare({ imageService: 'passthrough' }),
  session: false, // evita crear un almacén KV que el panel no usa
  integrations: [astromeleon()],
});
```

Compila con `npx astro build` y sube con `npx wrangler deploy`. Las claves se guardan una a una con
`npx wrangler secret put CMS_GITHUB_TOKEN`, y así con cada variable. Para que la web se actualice al
publicar, conecta el repositorio en el panel de Cloudflare: tu Worker, *Settings*, *Builds*.

### Web estática sin servidor

Si no quieres adaptador, la API puede vivir en un Cloudflare Worker aparte:

```ts
import { createWorkerHandler } from 'astromeleon/worker';
import type { CmsConfig } from 'astromeleon';
import config from './cms.json';

export default createWorkerHandler(config as unknown as CmsConfig, { allowedOrigins: ['https://cliente.com'] });
```

`cms.json` lo genera `npx astromeleon config worker/cms.json`; repítelo cuando cambies los campos. Pon
las mismas variables en el Worker y `apiBaseUrl: 'https://tu-worker.workers.dev/api/cms'` en la
config. En este modo la vista previa actualiza los textos e imágenes uno a uno, sin repintar la página
entera.

## Comandos

| Comando | Qué hace |
| --- | --- |
| `npx astromeleon init [--pages] [--admin-path <dirección>]` | Prepara la web |
| `npx astromeleon admin-path <dirección\|auto>` | Cambia la dirección del panel |
| `npx astromeleon add <bloque>` | Copia bloques básicos a la web |
| `npx astromeleon scan` | Resume una web existente |
| `npx astromeleon check` | Comprueba config y contenido |
| `npx astromeleon hash` | Contraseña y secreto para producción |
| `npx astromeleon config <archivo>` | Config completa en JSON, para el Worker |

## Desinstalar

Quita `astromeleon()` y su `import` de `astro.config`, y ejecuta `npm uninstall astromeleon`. Conserva
`src/cms/` si piensas volver.

## Licencia

MIT
