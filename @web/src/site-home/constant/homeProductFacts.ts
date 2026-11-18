const playActions = [
	"Interact.",
	"Discover.",
	"Build.",
	"Craft.",
];
const miniHeading = {
	lead: "Your first adventure.",
	emphasis: "All yours.",
};
const steamStatus = "Coming soon on Steam.";

/** Current product promises shared by desktop, mobile and public metadata. */
export const homeProductFacts = {
	playActions,
	identity:
		"Objects, animals, strange creatures: pick them up, move them around and try them together.",
	personality: "Cute creatures. Dark humour. Questionable ideas welcome.",
	story: {
		title: "A silver coin. A name that travelled the world.",
		description:
			"Build a town, mine silver and mint a thaler. Follow a story inspired by Jáchymov, near where Serakki is made: the town whose coins gave the dollar its name.",
		hint: "Start by clicking the mountains. Then try dragging your discoveries onto something else.",
		connections: "One discovery leads to another. What could you set in motion?",
	},
	autonomy: {
		introduction: "A world with a life of its own.",
		title: "Not every interaction starts with you.",
		description:
			"In Mini and Serakki, creatures wander, react to each other and get themselves into trouble. Step in, or watch what happens next.",
	},
	mini: {
		heading: miniHeading,
		invitation:
			"Pick up curious creatures, try unlikely combinations and follow a story to its ending. Serakki Mini is a complete desktop adventure.",
		offer: "Serakki Mini",
		steps: steamStatus,
	},
	comparison: {
		mini: {
			edition: "mini",
			pitch: "Follow the story. Wander off the path.",
			description:
				"A complete, self-contained adventure. Uncover its lore, play with its creatures and objects, and see what happens when you try the unexpected.",
			included: "One complete desktop adventure.",
			offer: "Serakki Mini",
			terms: steamStatus,
		},
		serakki: {
			edition: "serakki",
			pitch: "A world to play. Rules to play with.",
			description:
				"Explore dungeons, meet creatures and put a living world’s resources to work. Build an economy, follow your curiosity, then make worlds of your own in Studio.",
			included: "The full desktop game, its base world + Studio for creating worlds.",
			offer: "Serakki",
			terms: steamStatus,
		},
	} as const,
	experienceFeatures: [
		{
			title: "Follow more than a recipe.",
			description:
				"Venture into dungeons, meet creatures and discover how objects and inhabitants react to one another.",
		},
		{
			title: "Get things moving.",
			description:
				"Connect resources and production. One discovery feeds the next; a handful of items becomes a working economy.",
		},
		{
			title: "Then change the rules.",
			description:
				"Studio comes with Serakki. Invent your own items, interactions and worlds, and try them as you build.",
		},
	],
	experienceStatus: "Serakki includes the full desktop game, its base world and Studio.",
	outlook: {
		title: "Room for other worlds, too.",
		description:
			"More Serapacks could follow: free additions, DLC sold separately and worlds shared by other players. The next chapters aren’t written yet.",
	},
	studio: {
		context:
			"Desktop Studio is included with Serakki. Make worlds, creatures and the rules between them.",
		invent: "Creatures, recipes, art and music. Decide what reacts to what.",
		play: "Edit a rule, try it on the Board, see what changes. Keep experimenting.",
		share: "Pass your creations to other Serakki players. Custom worlds belong to the full game; Mini plays its own adventure.",
	},
	making: {
		invitation: "That bear could use a hand.",
		instruction:
			"Make a healing kit in the workshop below, then start the cure. Watch who changes.",
		mobile: "Even a healing kit can change a creature’s story. On a computer, you can try the workshop here and help this bear yourself.",
	},
	agents: {
		interlude: "One more thing…",
		title: "You & your agent.",
		tagline: "Build together.",
		context: "Agent tools are built into desktop Studio; the AI itself isn’t included.",
		example: {
			label: "Codex",
			href: "https://openai.com/codex/",
		},
		create: "Dream up creatures, items and worlds. Let your agent help bring them to life.",
		play: "Give it a challenge. Watch it move items, make things and test your rules.",
		inspect: "It sees the real Board, checks results and refines your rules.",
	},
	finalInvitation: "Try an example here or explore the desktop editions.",
	homeTitle: `Serakki — ${playActions.join(" ")}`,
	description: `${miniHeading.lead} ${miniHeading.emphasis} Serakki Mini is a complete desktop adventure. Explore a world of unexpected interactions. Serakki includes the full desktop game, its base world and Studio.`,
};
