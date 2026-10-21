import { match } from "ts-pattern";
import { readConfiguredOfferFn } from "~/stripe/fn/readConfiguredOfferFn";
import { readConfiguredProductStageFn } from "~/stripe/fn/readConfiguredProductStageFn";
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

const playActions = [
	"Interact.",
	"Discover.",
	"Build.",
	"Craft.",
];
const accountHeading = {
	lead: "Your first adventure.",
	emphasis: "All yours.",
};

/** Current product promises shared by desktop, mobile and public metadata. */
export const homeProductFacts = {
	playActions,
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
		heading: accountHeading,
		invitation:
			"Pick up curious creatures, try unlikely combinations and follow a story to its ending. Serakki Mini is a complete adventure you can play in your computer’s browser. No installation.",
		offer: "Free to claim",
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
			included: "The full game + Studio for creating worlds.",
			offer: serakkiPresentation.offer,
			terms: serakkiPresentation.terms,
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
	experienceStatus: serakkiPresentation.status,
	outlook: {
		title: "Room for other worlds, too.",
		description:
			"More Serapacks could follow: free additions, DLC sold separately and worlds shared by other players. The next chapters aren’t written yet.",
	},
	studio: {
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
	finalInvitation:
		"A complete adventure. Free to claim. Play Mini in your computer’s browser, with nothing to install.",
	homeTitle: `Serakki — ${playActions.join(" ")}`,
	description: `${accountHeading.lead} ${accountHeading.emphasis} Claim Mini, a complete adventure free to play in your computer’s browser. Explore a world of unexpected interactions. ${serakkiPresentation.status}`,
};
