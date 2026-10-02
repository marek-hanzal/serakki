import { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";
import { readWebsiteImageUrlFn } from "../../artwork/fn/readWebsiteImageUrlFn";

/** The website build has already verified every placement and resource reference. */
export const websitePlayground = WebsitePlaygroundSchema.parse(__WEBSITE_PLAYGROUND__);

const resourceUrls = new Map(
	websitePlayground.resources.map(({ uid, url }) => [
		uid,
		url,
	]),
);

export const readWebsiteResourceUrlFn = (uid: string): string => resourceUrls.get(uid) ?? "";

export const readWebsiteImageSourceFn = (
	role: keyof WebsitePlaygroundSchema.Type["images"],
): string => {
	const image = websitePlayground.images[role];
	return readWebsiteImageUrlFn(image.uid, image.width);
};
