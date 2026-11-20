import { SiteContentSchema } from "~web/site-home/schema/SiteContentSchema";

/**
 * One admitted snapshot ties prerendered page content to its exact demo pack.
 * Closed grammar exception: the compiler-injected `__SITE_CONTENT__` is parsed once at module
 * initialization and fails fast. The Vite config owns file reads, hash and URL; `build/site.ts`
 * holds only the pure pack-to-content projection, and production never imports it.
 */
export const siteContent = SiteContentSchema.parse(__SITE_CONTENT__);
