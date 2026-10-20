import { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";

/** The website build has already verified every placement and resource reference. */
export const websitePlayground = WebsitePlaygroundSchema.parse(__WEBSITE_PLAYGROUND__);
