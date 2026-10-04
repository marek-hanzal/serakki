import { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";
import { readWebsiteImageUrlFn } from "../../artwork/fn/readWebsiteImageUrlFn";
import { websiteImageWidths } from "../../artwork/config/websiteImageWidths";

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
): string => {
	const uid = websitePlayground.images[role];
	return readWebsiteImageUrlFn(uid, websiteImageWidths[role], resources.get(uid)?.title ?? role);
};
