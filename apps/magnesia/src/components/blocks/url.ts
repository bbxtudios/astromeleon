/** Añade el `base` de la web a las rutas internas ('/uploads/a.webp'). */
export function withBase(url: string): string {
  return url.startsWith('/') && !url.startsWith('//')
    ? `${import.meta.env.BASE_URL.replace(/\/$/, '')}${url}`
    : url;
}
