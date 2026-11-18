import type site from "../../../site.json";
import { websitePlayground } from "~web/site-playground/config/websitePlayground";
import { readWebsiteResourceUrlFn } from "./readWebsiteResourceUrlFn";

export const readWebsiteImageSourceFn = (role: keyof typeof site.images): string =>
	readWebsiteResourceUrlFn(websitePlayground.images[role]);
