import { homeProductFacts } from "~/site-home/constant/homeProductFacts";

export const siteIdentity = {
	origin: "https://serakki.dev",
	homeTitle: `Serakki — ${homeProductFacts.playActions.join(" ")}`,
	description: `${homeProductFacts.account.heading.lead} ${homeProductFacts.account.heading.emphasis} Claim Mini, a complete adventure free to play in your computer’s browser. Explore a world of unexpected interactions. ${homeProductFacts.experienceStatus}`,
	socialImagePath: "/media/serakki-social.png",
	assetBaseUrl: new URL(import.meta.env?.BASE_URL ?? "/", "https://serakki.dev").href,
	socialImageWidth: 1200,
	socialImageHeight: 630,
	socialImageDescription:
		"Serakki: Your next what if? A glowing forest portal beside a campsite and packed travel gear.",
	miniImagePath: "/media/serakki-unicorn-social.jpg",
	author: "Marek Hanzal",
	madeIn: {
		label: "Proudly made in Karlovy Vary",
		href: "https://www.karlovyvary.cz/en",
	},
	contact: "mailto:support@serakki.dev",
	discord: "https://discord.gg/XtjRQgbdrK",
	youtube: "https://www.youtube.com/@Serakki-Game",
};
