import { websitePlayground } from "~web/site-playground/config/websitePlayground";

export const readWebsiteResourceUrlFn = (uid: number): string =>
	websitePlayground.resources[uid] ?? "";
