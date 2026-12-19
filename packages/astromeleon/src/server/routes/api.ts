import type { APIRoute } from 'astro';
import cmsConfig from 'virtual:astromeleon/config';
import { basePath, projectRootDir } from 'virtual:astromeleon/runtime';
import { errorResponse, handleCmsApiRequest } from '../router.js';
import { createStorageAdapter, readRuntimeEnv } from '../runtime.js';

export const prerender = false;

export const ALL: APIRoute = async (context) => {
  const isDev = import.meta.env.DEV;
  const env = await readRuntimeEnv(context.locals, isDev);
  try {
    const adapter = await createStorageAdapter(env, isDev ? { rootDir: projectRootDir } : {});
    return await handleCmsApiRequest(context.request, {
      config: cmsConfig,
      adapter,
      env,
      apiPrefix: `${basePath}/api/cms`,
    });
  } catch (err: unknown) {
    return errorResponse(err);
  }
};
