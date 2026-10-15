import { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";

/** The website build has already verified every placement and resource reference. */
export const websitePlayground = WebsitePlaygroundSchema.parse(__WEBSITE_PLAYGROUND__);

const resources = new Map(Object.entries(websitePlayground.resources));

export const readWebsiteResourceUrlFn = (uid: string): string => resources.get(uid) ?? "";

export const readWebsiteImageSourceFn = (
	role: keyof WebsitePlaygroundSchema.Type["images"],
): string => readWebsiteResourceUrlFn(websitePlayground.images[role]);
