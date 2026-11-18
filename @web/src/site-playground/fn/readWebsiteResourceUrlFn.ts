import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { readWebsitePackResourceUrlFn } from "./readWebsitePackResourceUrlFn";

/** Page visuals are Artwork or Images; both use the pack's flat AVIF paths. */
export const readWebsiteResourceUrlFn = (uid: number): string =>
	readWebsitePackResourceUrlFn(websitePlayground.packUrl, {
		uid,
		type: "image",
	});
