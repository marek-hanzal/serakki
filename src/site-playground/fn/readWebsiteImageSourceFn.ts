import type { WebsitePlaygroundSchema } from "~/site-playground/schema/WebsitePlaygroundSchema";
import { websitePlayground } from "~/site-playground/config/websitePlayground";
import { readWebsiteResourceUrlFn } from "./readWebsiteResourceUrlFn";

export const readWebsiteImageSourceFn = (
	role: keyof WebsitePlaygroundSchema.Type["images"],
): string => readWebsiteResourceUrlFn(websitePlayground.images[role]);
