import { serakkiIdentity } from "~/serakki-brand/constant/serakkiIdentity";

export const siteImages = {
	socialImagePath: "/media/serakki-social.png",
	assetBaseUrl: new URL(import.meta.env?.BASE_URL ?? "/", serakkiIdentity.origin).href,
	socialImageWidth: 1200,
	socialImageHeight: 630,
	socialImageDescription:
		"Serakki: Your next what if? A glowing forest portal beside a campsite and packed travel gear.",
	miniImagePath: "/media/serakki-unicorn-social.jpg",
};
