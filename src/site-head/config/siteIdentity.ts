export const siteIdentity = {
	origin: "https://serakki.dev",
	homeTitle: "Serakki — Discover, Build, Craft, Merge",
	description:
		"Your first world is on me. Create a Serakki account and claim Mini, a complete adventure to play in your browser. The full Serakki game and its Editor require a separate purchase.",
	socialImagePath: "/media/serakki-board-social.png",
	assetBaseUrl: new URL(import.meta.env?.BASE_URL ?? "/", "https://serakki.dev").href,
	socialImageWidth: 1664,
	socialImageHeight: 987,
	socialImageDescription:
		"Staged Serakki Board with crop fields, farm animals, buildings and a village workshop.",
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
