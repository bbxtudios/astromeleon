<!-- astromeleon:inicio -->
## Panel de edición (astromeleon)

El cliente edita esta web en `/admin`. Antes de cambiar páginas, componentes o contenido lee
`node_modules/astromeleon/llms.txt`.

- El contenido vive en JSON y Markdown; nunca escribas a mano en un `.astro` un texto que el cliente deba poder cambiar.
- Todo lo que solo usa el panel está en `src/cms/`. Los `.astro` no importan nada de `astromeleon`: la web debe funcionar igual sin él.
- Para añadir bloques, campos, editores o pantallas propias crea archivos en `src/cms/`; no modifiques el paquete.
- Al terminar ejecuta `npx astromeleon check`.
<!-- astromeleon:fin -->
