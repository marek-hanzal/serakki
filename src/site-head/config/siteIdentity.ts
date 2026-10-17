export const siteIdentity = {
	origin: "https://serakki.dev",
	homeTitle: "Serakki — Discover, Build, Craft, Merge",
	description:
		"Discover, build, craft and merge in a world of unexpected combinations. Claim free Serakki Mini for your online account or download it for Windows, macOS and Linux. The full Serakki game requires a paid licence.",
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
