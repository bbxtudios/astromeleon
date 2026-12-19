import type {
  AdminApi,
  AdminExtensions,
  PanelDefinition,
  WidgetDefinition,
} from '../../admin-sdk.js';
import { normalizeFieldsData } from '../../config.js';
import { openMediaPicker } from '../fields/MediaDialog.js';
import { api } from './api.js';
import { go } from './router.js';
import {
  createEntry,
  deleteDoc,
  docKey,
  editDoc,
  getState,
  loadDoc,
  notify,
  subscribe,
} from './store.js';

/** Lo que aporta la web desde `src/cms/widgets` y `src/cms/panels`. */
const registry = (window as unknown as { __ASTROMELEON_EXTENSIONS__?: Partial<AdminExtensions> })
  .__ASTROMELEON_EXTENSIONS__;

export const widgets = (registry?.widgets ?? {}) as Record<string, WidgetDefinition>;
export const panels: Record<string, PanelDefinition> = registry?.panels ?? {};

export const adminApi: AdminApi = {
  getGlobal: async (id) => structuredClone((await loadDoc('global', id)).draft.data),

  async setGlobal(id, data) {
    const doc = await loadDoc('global', id);
    editDoc(doc.key, (content) => ({ ...content, data: structuredClone(data) }), 'panel');
  },

  async listEntries(collectionId) {
    const published = await api.entries(collectionId);
    const local = Object.values(getState().docs).filter(
      (doc) => doc.kind === 'entry' && doc.id === collectionId
    );
    const localSlugs = new Set(local.map((doc) => doc.slug));
    return [
      ...published
        .filter((entry) => !localSlugs.has(entry.slug))
        .map((entry) => ({ slug: entry.slug, data: entry.data, body: '' })),
      ...local
        .filter((doc) => !doc.deleted)
        .map((doc) => ({
          slug: doc.slug ?? '',
          data: structuredClone(doc.draft.data),
          body: doc.draft.body,
        })),
    ].sort((a, b) => a.slug.localeCompare(b.slug));
  },

  async saveEntry(collectionId, slug, data, body) {
    const { config } = getState();
    const fields = config.collections[collectionId]?.fields ?? {};
    const doc = await loadDoc('entry', collectionId, slug).catch(() => null);
    if (doc) {
      editDoc(
        doc.key,
        (content) => ({
          data: normalizeFieldsData(
            fields,
            { ...content.data, ...structuredClone(data) },
            config
          ),
          body: body ?? content.body,
        }),
        'panel'
      );
    } else {
      createEntry(collectionId, slug, {
        data: normalizeFieldsData(fields, structuredClone(data), config),
        body: body ?? '',
      });
    }
  },

  async deleteEntry(collectionId, slug) {
    await loadDoc('entry', collectionId, slug);
    deleteDoc(docKey('entry', collectionId, slug));
  },

  pickMedia: openMediaPicker,
  navigate: go,
  notify: (message, kind = 'success') => notify(message, kind),
  onChange: subscribe,
};
