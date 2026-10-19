import { homeProductFacts } from "~/site-home/config/homeProductFacts";

export const siteIdentity = {
	origin: "https://serakki.dev",
	homeTitle: "Serakki — Discover, Build, Craft, Merge",
	description: `${homeProductFacts.account.heading.lead} ${homeProductFacts.account.heading.emphasis} Create a Serakki account and claim Mini, a complete adventure to play in your browser. The full Serakki game and its Editor require a separate purchase.`,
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
