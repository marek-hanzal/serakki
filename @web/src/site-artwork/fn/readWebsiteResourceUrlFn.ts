import { siteContent } from "~web/site-home/constant/siteContent";
import { readDemoResourceUrlFn } from "~web/demo-game/fn/readDemoResourceUrlFn";

/** Page visuals are Artwork or Images; both use the pack's flat AVIF paths. */
export const readWebsiteResourceUrlFn = (uid: number): string =>
	readDemoResourceUrlFn(siteContent.packUrl, {
		uid,
		type: "image",
	});
