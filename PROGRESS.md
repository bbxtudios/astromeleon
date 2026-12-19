# Progreso de `astromeleon`

Notas para quien trabaje en el plugin: qué hay en el repositorio, cómo se publica y por qué está hecho así.

## Qué hay

| Carpeta | Contenido |
| --- | --- |
| `packages/astromeleon` | El plugin. Uso: `README.md`. Guía para agentes: `llms.txt` |
| `apps/magnesia` | Demo a medida: sala de escalada con editor y pantalla propios en `src/cms/` |
| `apps/playground` | Demo de web ya existente adaptada: páginas por bloques y blog |
| `iniciar-local.bat` | Menú para abrir cualquiera de las demos |

La documentación para personas, en castellano e inglés, está en https://docs.bbxtudios.com/astromeleon/.
Se escribe en otro repositorio, `bbxtudios-docs`,
carpetas `docs/astromeleon/` y `docs/en/astromeleon/`. Si cambia un comando, un campo o una opción,
hay que actualizar las dos, además de `llms.txt`.

## Publicación

`astromeleon` está en npm (primera versión: 0.1.0, 2026-12-19): https://www.npmjs.com/package/astromeleon.
Para sacar otra versión:

1. Sube `version` en `packages/astromeleon/package.json`. Un número ya publicado no se puede repetir.
2. Sube el cambio a `main`. `.github/workflows/publicar.yml` pasa las pruebas, compila, publica en npm y crea la descarga en GitHub. Si la
   versión ya existe en npm, pasa las pruebas y no publica nada.

npm reconoce a GitHub por la «publicación de confianza» del paquete (repositorio y nombre de ese archivo),
sin tokens. Si cambia el nombre del repositorio o del archivo, hay que crearla de nuevo en npm y poner el
repositorio nuevo en `repository.url`. A mano: `npm publish ./packages/astromeleon --access public`, que
pide la verificación en dos pasos.

Los cambios de `README.md` y `llms.txt` no llegan a quien instala el paquete hasta que se publica.

## Decisiones de diseño

- **Sin SDK en la web.** La web importa sus JSON con normalidad y ningún `.astro` depende del plugin, para poder desinstalarlo.
- **La vista previa pinta la página real** en el servidor con los borradores, en vez de parchear textos.
  El parcheo queda como alternativa para webs estáticas con Worker y para los artículos Markdown.
- **Todo lo del panel vive en `src/cms/`** y se detecta por nombre de archivo: bloques, widgets,
  pantallas, extensiones y `admin.css`.
- **Arrastre propio** en lugar de `@dnd-kit`, porque hay que soltar bloques dentro del iframe.

## Comandos del repositorio

- `pnpm test`: pruebas del plugin.
- `pnpm typecheck`: tipos del plugin y de las demos.
- `pnpm build`: compila el plugin y las demos.
- `pnpm demo`: lo mismo que `iniciar-local.bat`.
