import { SiteContentSchema } from "~web/site-home/schema/SiteContentSchema";

/** One admitted snapshot ties prerendered page content to its exact demo pack. */
export const siteContent = SiteContentSchema.parse(__SITE_CONTENT__);
