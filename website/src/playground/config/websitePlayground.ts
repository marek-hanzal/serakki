import { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";

/** The website build has already verified every placement and resource reference. */
export const websitePlayground = WebsitePlaygroundSchema.parse(__WEBSITE_PLAYGROUND__);

const resources = new Map(
	websitePlayground.resources.map((resource) => [
		resource.uid,
		resource,
	]),
);

export const readWebsiteResourceUrlFn = (uid: string): string => resources.get(uid)?.url ?? "";

export const readWebsiteImageSourceFn = (
	role: keyof WebsitePlaygroundSchema.Type["images"],
): string => readWebsiteResourceUrlFn(websitePlayground.images[role]);
