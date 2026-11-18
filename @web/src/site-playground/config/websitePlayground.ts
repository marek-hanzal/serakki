import { WebsitePlaygroundSchema } from "~web/site-playground/schema/WebsitePlaygroundSchema";

/** One admitted snapshot ties prerendered page content to its exact demo pack. */
export const websitePlayground = WebsitePlaygroundSchema.parse(__WEBSITE_PLAYGROUND__);
