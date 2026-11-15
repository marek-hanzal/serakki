import { websitePlayground } from "~/site-playground/config/websitePlayground";

export const readWebsiteResourceUrlFn = (uid: number): string =>
	websitePlayground.resources[uid] ?? "";
