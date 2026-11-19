import type site from "../../../site.json";
import { siteContent } from "~web/site-home/constant/siteContent";
import { readWebsiteResourceUrlFn } from "./readWebsiteResourceUrlFn";

export const readWebsiteImageSourceFn = (role: keyof typeof site.images): string =>
	readWebsiteResourceUrlFn(siteContent.images[role]);
