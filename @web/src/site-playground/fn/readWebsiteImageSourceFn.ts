import type { WebsitePlaygroundSchema } from "~web/site-playground/schema/WebsitePlaygroundSchema";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { readWebsiteResourceUrlFn } from "./readWebsiteResourceUrlFn";

export const readWebsiteImageSourceFn = (
	role: keyof WebsitePlaygroundSchema.Type["images"],
): string => readWebsiteResourceUrlFn(websitePlayground.images[role]);
