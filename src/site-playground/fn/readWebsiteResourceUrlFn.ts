import { websitePlayground } from "~/site-playground/config/websitePlayground";

const resources = new Map(Object.entries(websitePlayground.resources));

export const readWebsiteResourceUrlFn = (uid: string): string => resources.get(uid) ?? "";
