import { WebsitePlaygroundSchema } from "../schema/WebsitePlaygroundSchema";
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
	return (
		resources
			.get(uid)
			?.renditions.find((rendition) => rendition.width === websiteImageWidths[role])?.url ??
		""
	);
};
