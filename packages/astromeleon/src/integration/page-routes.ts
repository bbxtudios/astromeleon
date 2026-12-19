/** Enrutado mínimo sobre `src/pages`, para saber qué archivo .astro pinta cada URL del editor. */
export interface PageRoute {
  /** Ruta del archivo desde la raíz del proyecto, con '/' inicial. */
  file: string;
  segments: RouteSegment[];
}

export type RouteSegment =
  | { kind: 'static'; value: string }
  | { kind: 'param'; prefix: string; name: string; suffix: string }
  | { kind: 'rest'; name: string };

export interface PageRouteMatch {
  file: string;
  params: Record<string, string | undefined>;
}

export function parsePageRoute(file: string, pagesDir: string): PageRoute | null {
  const relative = file.slice(pagesDir.length).replace(/^\/+/, '').replace(/\.astro$/, '');
  const parts = relative.split('/');
  // Astro ignora los archivos y carpetas que empiezan por "_".
  if (parts.some((part) => part.startsWith('_'))) return null;
  if (parts.at(-1) === 'index') parts.pop();
  return {
    file,
    segments: parts.map((part): RouteSegment => {
      const rest = /^\[\.\.\.([^\]]+)\]$/.exec(part);
      if (rest?.[1]) return { kind: 'rest', name: rest[1] };
      const param = /^([^[]*)\[([^\]]+)\](.*)$/.exec(part);
      if (param) {
        return {
          kind: 'param',
          prefix: param[1] ?? '',
          name: param[2] ?? '',
          suffix: param[3] ?? '',
        };
      }
      return { kind: 'static', value: part };
    }),
  };
}

function matchSegments(
  segments: RouteSegment[],
  parts: string[]
): Record<string, string | undefined> | null {
  const [segment, ...others] = segments;
  if (!segment) return parts.length === 0 ? {} : null;
  if (segment.kind === 'rest') {
    for (let taken = parts.length; taken >= 0; taken--) {
      const tail = matchSegments(others, parts.slice(taken));
      if (tail) return { [segment.name]: parts.slice(0, taken).join('/') || undefined, ...tail };
    }
    return null;
  }
  const part = parts[0];
  if (part === undefined) return null;
  if (segment.kind === 'static') {
    return part === segment.value ? matchSegments(others, parts.slice(1)) : null;
  }
  if (
    !part.startsWith(segment.prefix) ||
    !part.endsWith(segment.suffix) ||
    part.length <= segment.prefix.length + segment.suffix.length
  ) {
    return null;
  }
  const value = part.slice(segment.prefix.length, part.length - segment.suffix.length);
  const tail = matchSegments(others, parts.slice(1));
  return tail ? { [segment.name]: value, ...tail } : null;
}

const WEIGHT = { static: 0, param: 1, rest: 2 } as const;

/** Misma prioridad que Astro: estático antes que parámetro, parámetro antes que resto. */
export function comparePageRoutes(a: PageRoute, b: PageRoute): number {
  for (let i = 0; i < Math.max(a.segments.length, b.segments.length); i++) {
    const left = a.segments[i];
    const right = b.segments[i];
    if (!left) return right?.kind === 'rest' ? -1 : 1;
    if (!right) return left.kind === 'rest' ? 1 : -1;
    const diff = WEIGHT[left.kind] - WEIGHT[right.kind];
    if (diff !== 0) return diff;
  }
  return a.file.localeCompare(b.file);
}

export function matchPageRoute(routes: PageRoute[], pathname: string): PageRouteMatch | null {
  const parts = decodeURIComponent(pathname)
    .split('/')
    .filter((part) => part !== '');
  for (const route of routes) {
    const params = matchSegments(route.segments, parts);
    if (params) return { file: route.file, params };
  }
  return null;
}
