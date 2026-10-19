import { match } from "ts-pattern";
import {
	readConfiguredOfferFn,
	readConfiguredProductStageFn,
} from "~/stripe/config/configuredOffers";
import { readProductStageLabelFn } from "~/stripe/fn/readProductStageLabelFn";

const serakkiStage = readConfiguredProductStageFn("serakki");
const serakkiPresentation = match(
	serakkiStage === "development" || readConfiguredOfferFn("serakki") !== undefined
		? serakkiStage
		: undefined,
)
	.with("development", (stage) => ({
		offer: readProductStageLabelFn(stage),
		terms: "More trouble is brewing. Serakki and Studio are still in development.",
		status: "Serakki and its included Studio are in development. Coming soon; purchases are not open yet.",
	}))
	.with("early-access", (stage) => ({
		offer: readProductStageLabelFn(stage),
		terms: "Buy Serakki and see what you can set in motion.",
		status: "Serakki is available in Early Access and includes the full game and Studio.",
	}))
	.with("released", () => ({
		offer: "Bring your own coins.",
		terms: "Buy Serakki when you’re ready to make more trouble.",
		status: "Serakki includes the full game and Studio.",
	}))
	.with(undefined, () => ({
		offer: "Currently unavailable",
		terms: "Serakki isn’t available to buy right now.",
		status: "Serakki purchases are currently unavailable. The full game includes Studio.",
	}))
	.exhaustive();

/** Current product promises shared by desktop, mobile and public metadata. */
export const homeProductFacts = {
	playActions: [
		"Interact.",
		"Discover.",
		"Build.",
		"Craft.",
	],
	identity:
		"Objects, animals, strange creatures: pick them up, move them around and try them together.",
	personality: "Cute creatures. Dark humour. Questionable ideas welcome.",
	autonomy: {
		introduction: "A world with a life of its own.",
		title: "Not every interaction starts with you.",
		description:
			"In Mini and Serakki, creatures wander, react to each other and get themselves into trouble. Step in, or watch what happens next.",
	},
	account: {
		destination: "/my/mini/claim",
		heading: {
			lead: "Your first adventure.",
			emphasis: "All yours.",
		},
		invitation:
			"Pick up curious creatures, try unlikely combinations and follow a story to its ending. Serakki Mini is a complete adventure, free to claim and play in your computer’s browser. No installation.",
		steps: "Create an account. Claim Mini. Jump in.",
	},
	comparison: {
		mini: {
			edition: "mini",
			pitch: "Follow the story. Wander off the path.",
			description:
				"A complete, self-contained adventure. Uncover its lore, play with its creatures and objects, and see what happens when you try the unexpected.",
			included: "One whole adventure, from beginning to end.",
			offer: "Your welcome gift.",
			terms: "Claim it for free after signing up. No Serakki purchase needed.",
		},
		serakki: {
			edition: "serakki",
			pitch: "A world to play. Rules to play with.",
			description:
				"Explore dungeons, meet creatures and put a living world’s resources to work. Build an economy, follow your curiosity, then make worlds of your own in Studio.",
			included: "The full game + Studio, the world editor.",
			offer: serakkiPresentation.offer,
			terms: serakkiPresentation.terms,
		},
	} as const,
	experienceDescription: [
		"Dungeons to explore. An ",
		{
			emphasis: "economy you set in motion",
		},
		". And ",
		{
			emphasis: "Studio",
		},
		", to make the rules your own.",
	],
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
	experienceStatus: serakkiPresentation.status,
	outlook: {
		title: "Room for other worlds, too.",
		description:
			"Future Serapacks could bring free additions, separately paid DLC and worlds shared by other players. These are possibilities, not part of today’s included content; what arrives and when depends on future releases and their creators.",
	},
	editor: {
		context: "Included with Serakki. Make worlds, creatures and the rules between them.",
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
		title: "You & your agent.",
		context: "An optional extra for desktop Studio. You don’t need AI to play or create.",
		create: "Connect your own agent through MCP, Studio’s tool connection. With its own image tools, it can make and import art, items, recipes and Boards.",
		play: "It can move items and run production in your project. Give it a challenge, work together, or see what it tries.",
		inspect:
			"Actual artwork and Board screenshots let it check what happened and adjust the rules.",
		boundary:
			"Bring a compatible agent and any external tools you want to use. Those services are separate from Serakki.",
	},
	finalInvitation:
		"A complete adventure. Free to claim. Play Mini in your computer’s browser, with nothing to install.",
};
