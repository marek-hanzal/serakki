import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";
import { materialInputFn } from "./production";

export const cureLineUid = "healing-cure";

const unlockQuery = {
	selector: {
		type: "item" as const,
		itemUid: "healing-unlocked",
	},
	distance: "far" as const,
};

const healedQuery = {
	selector: {
		type: "item" as const,
		itemUid: "healing-complete",
	},
	distance: "far" as const,
};

const dropItemFn = (itemUid: string) =>
	({
		type: "item",
		itemUid,
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		rules: [],
	}) satisfies ItemOutcomeSchema.Type;

const supplyItemFn = (uid: string, title: string, artworkUid = uid) =>
	({
		uid,
		title,
		ui: "simple" as const,
		artwork: {
			scale: 1,
			default: [
				artworkUid,
			],
		},
		maxQueueSize: 1,
		lines: [],
	}) satisfies ItemSchema.Type;

/** The landing's healing scenario is independent of the Editor's workshop seed. */
export const healing = {
	meta: {
		runtime: "mini",
		id: "website-healing",
		title: "The Department of Second Chances",
		board: {
			width: 4,
			height: 3,
		},
	},
	resources: {
		hero: "healing-kit",
	},
	start: {
		currentSpace: 0,
		spaces: [
			{
				space: 0,
				templateUid: "healing-demo",
			},
		],
	},
	templates: [
		{
			uid: "healing-demo",
			title: "First aid",
			width: 4,
			height: 3,
			board: [
				{
					x: 1,
					y: 0,
					itemUid: "workshop",
				},
				...[
					0,
					1,
					2,
				].flatMap((x) => [
					{
						x,
						y: 1,
						itemUid: "medicine-jar",
					},
					{
						x,
						y: 2,
						itemUid: "cotton-fabric",
					},
				]),
			],
		},
	],
	items: {
		workshop: {
			uid: "workshop",
			title: "The Department of Second Chances",
			description:
				"Good intentions won't fix everything. Pack a Healing Kit and help the bear.",
			ui: "default",
			artwork: {
				scale: 1,
				default: [
					"healing-kit",
				],
			},
			maxQueueSize: 3,
			lines: [
				{
					uid: "healing-pack-kit",
					title: "Prepare a Healing Kit",
					description:
						"One medicine jar and one piece of fabric. For whatever's wrong with that bear.",
					artwork: "healing-kit",
					runtimeMs: 3000,
					trigger: "manual",
					weight: 1,
					default: false,
					show: true,
					enable: true,
					input: [
						materialInputFn("medicine-jar", 1),
						materialInputFn("cotton-fabric", 1),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									// The dummy records crafting independently of the consumable kit.
									outcome: [
										dropItemFn("healing-kit"),
										dropItemFn("healing-unlocked"),
									],
								},
							],
						},
					],
					rules: [
						{
							type: "disable",
							hint: "Kit prepared. No more packing needed.",
							when: [
								{
									type: "exists",
									query: unlockQuery,
								},
							],
						},
						{
							type: "hide",
							when: [
								{
									type: "exists",
									query: healedQuery,
								},
							],
						},
					],
				},
				{
					uid: cureLineUid,
					title: "Cure the bear",
					description: "Patch him up. Those stitches have seen enough.",
					artwork: "teddy-bear",
					runtimeMs: 1000,
					trigger: "manual",
					weight: 1,
					default: false,
					show: true,
					enable: false,
					input: [
						materialInputFn("healing-kit", 1),
					],
					outcome: [
						{
							weight: 1,
							rules: [],
							roll: [
								{
									type: "guaranteed",
									outcome: [
										dropItemFn("healing-complete"),
									],
								},
							],
						},
					],
					rules: [
						{
							type: "enable",
							hint: "Make a Healing Kit first, then click Cure to help the bear.",
							when: [
								{
									type: "exists",
									query: unlockQuery,
								},
							],
						},
						{
							type: "disable",
							hint: "Bear healed. Job done.",
							when: [
								{
									type: "exists",
									query: healedQuery,
								},
							],
						},
					],
				},
			],
		},
		"medicine-jar": supplyItemFn("medicine-jar", "Medicine Jar"),
		"cotton-fabric": supplyItemFn("cotton-fabric", "Cotton Fabric"),
		"healing-kit": supplyItemFn("healing-kit", "Healing Kit"),
		"healing-unlocked": supplyItemFn("healing-unlocked", "Cure unlocked", "healing-kit"),
		"healing-complete": supplyItemFn("healing-complete", "Bear healed", "teddy-bear"),
	},
} satisfies GameConfigSchema.Type;
