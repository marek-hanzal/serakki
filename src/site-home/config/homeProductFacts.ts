/** Approved product facts shared by independent desktop and mobile compositions. */
export const homeProductFacts = {
	playActions: [
		"Discover.",
		"Build.",
		"Craft.",
		"Merge.",
	],
	account: {
		destination: "/my/games",
		heading: {
			lead: "Your first world.",
			emphasis: "All yours.",
		},
		invitation:
			"Create an account and claim Serakki Mini, a complete adventure with a story of its own. Hop in through your browser. And if the full Serakki catches your eye, that one comes with a price tag.",
	},
	comparison: {
		mini: {
			edition: "mini",
			pitch: "See where the story takes you.",
			description:
				"A compact world with its own beginning and ending. Wander off the path, uncover its lore and try things just to see what happens.",
			play: "Exploration, lore & interactions",
			included: "The complete Mini adventure",
			offer: "A welcome gift.",
			terms: "Claim Mini after you sign up.",
			assurance: {
				title: "Yours, from start to finish.",
				description:
					"Follow a hunch, try the unexpected and see the story through. Mini is complete on its own, from the first discovery to the ending. You don’t need to buy Serakki to enjoy any of it.",
			},
		},
		serakki: {
			edition: "serakki",
			pitch: "Put your ideas to work.",
			description:
				"Turn resources and recipes into a working economy. Build production chains, then invent worlds with your own rules in the included Studio.",
			play: "Crafting, production & connected systems",
			included: "The full economy game + Studio",
			offer: "Bring your own coins.",
			terms: "Buy Serakki and see what you can set in motion.",
			outlook: {
				title: "And room for more.",
				description:
					"Serakki could grow with more Serapacks: free additions, paid DLC bought separately, and community worlds if their creators choose to share. These are possible next chapters; what arrives and when isn’t guaranteed.",
			},
		},
	} as const,
	experienceDescription: [
		"Turn resources into a ",
		{
			emphasis: "working economy",
		},
		". Shape its systems, then make worlds with ",
		{
			emphasis: "your own rules",
		},
		".",
	],
	experienceFeatures: [
		{
			title: "An economy of your own",
			description:
				"Connect resources, recipes and production chains. Find the combinations that make it all work.",
		},
		{
			title: "More worlds, over time",
			description:
				"Further Serapacks are planned. Some may be free; paid DLC is sold separately. Community releases depend on their creators.",
		},
		{
			title: "The World Editor, included",
			description:
				"Create worlds others can play, with your own rules, creatures and recipes.",
		},
	],
	experienceStatus: "Full game. Studio included. Separate purchase.",
	experienceSteam: "Coming to Steam",
	editor: {
		invent: "Creatures, recipes, art and music. Give them your rules.",
		play: "The Board plays alongside your edits. Change a rule. Try again.",
		share: "Share your worlds with other Serakki players. Playing custom and community worlds requires the full Serakki game; Mini plays only its own adventure.",
	},
	agents: {
		title: "You & your agent.",
		context: "Optional MCP tools for the desktop Editor.",
		create: "Give it an idea. Your agent can generate and import artwork, then build items, recipes and whole Boards with MCP.",
		play: "Your agent moves items and runs production. Work together, or let it play on its own.",
		inspect:
			"It sees real artwork and Board screenshots, checks the outcome and adjusts the rules.",
	},
};
