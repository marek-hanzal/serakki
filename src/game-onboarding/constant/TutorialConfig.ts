import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import bundledTranslations from "~/game-language/translations.json";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

const TutorialPortal = {
	campSpaceUid: "portal-camp-example",
	woodlandSpaceUid: "portal-woodland-example",
} as const;

const ConditionUid = {
	always: "tutorial:condition:always",
	never: "tutorial:condition:never",
} as const;

const ItemUid = {
	axe: "axe",
	log: "log",
	wood: "wood",
	flint: "flint",
	camp: "camp",
	fire: "fire",
	puppy: "puppy",
	pillow: "pillow",
	playfulPuppy: "playful-puppy",
	fluff: "fluff",
	workshop: "workshop",
	stone: "stone",
	woodlandPortal: "woodland-portal",
	returnPortal: "return-portal",
	fawn: "fawn",
} as const;
const items = {
	[ItemUid.axe]: {
		uid: ItemUid.axe,
		title: "Axe",
		description: "Drag the axe onto the log. You keep the axe.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "axe-art",
		},
		maxQueueSize: 1,
		lines: [],
		merge: [
			{
				target: {
					type: "item",
					itemUid: ItemUid.log,
				},
				action: "use",
				effect: "replace",
				result: ItemUid.wood,
			},
		],
	},
	[ItemUid.log]: {
		uid: ItemUid.log,
		title: "Log",
		description: "Wood for the fire. Split it with the axe first.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "log-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.wood]: {
		uid: ItemUid.wood,
		title: "Firewood",
		description: "Much more willing to burn now.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "wood-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.flint]: {
		uid: ItemUid.flint,
		title: "Fire starter",
		description: "Drag the fire starter onto the prepared firepit.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "flint-art",
		},
		maxQueueSize: 1,
		lines: [],
		merge: [
			{
				target: {
					type: "item",
					itemUid: ItemUid.camp,
				},
				action: "use",
				effect: "replace",
				result: ItemUid.fire,
			},
		],
	},
	[ItemUid.camp]: {
		uid: ItemUid.camp,
		title: "Prepared firepit",
		description: "The wood is ready. All it needs is a spark.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "camp-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.fire]: {
		uid: ItemUid.fire,
		title: "Campfire",
		description: "Some warmth. And your first discovery.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fire-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.puppy]: {
		uid: ItemUid.puppy,
		title: "Curious puppy",
		description: "Can't sit still. Grab it and it will wait to see where you put it.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "puppy-art",
		},
		maxQueueSize: 1,
		interval: {
			intervalMs: 2800,
		},
		lines: [
			{
				uid: "puppy-wander",
				ui: "default",
				title: "Explore the surroundings",
				trigger: "clock-interval",
				weight: 1,
				default: false,
				show: ConditionUid.never,
				hide: ConditionUid.never,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
				runtimeMs: 0,
				input: [],
				outcome: [
					{
						weight: 1,
						enable: ConditionUid.always,
						disable: ConditionUid.never,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "move",
										distance: "close",
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
		],
	},
	[ItemUid.pillow]: {
		uid: ItemUid.pillow,
		title: "Pillow",
		description: "Soft. Fluffy. Somewhat endangered in the presence of a puppy.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "pillow-art",
		},
		maxQueueSize: 1,
		lines: [],
		merge: [
			{
				target: {
					type: "item",
					itemUid: ItemUid.puppy,
				},
				action: "consume",
				effect: "replace",
				result: ItemUid.playfulPuppy,
			},
		],
	},
	[ItemUid.playfulPuppy]: {
		uid: ItemUid.playfulPuppy,
		title: "Puppy with a pillow",
		description: "Well, that took all of two seconds.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "playful-puppy-art",
		},
		maxQueueSize: 1,
		lifetime: {
			durationMs: 2000,
			enable: true,
			rules: [],
		},
		lines: [
			{
				uid: "puppy-finish-playing",
				ui: "default",
				title: "Finish the masterpiece",
				trigger: "item-termination",
				terminationCause: "expired",
				weight: 1,
				default: false,
				show: ConditionUid.never,
				hide: ConditionUid.never,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
				runtimeMs: 0,
				input: [],
				outcome: [
					{
						weight: 1,
						enable: ConditionUid.always,
						disable: ConditionUid.never,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										itemUid: ItemUid.puppy,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
									{
										type: "item",
										itemUid: ItemUid.fluff,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
		],
	},
	[ItemUid.fluff]: {
		uid: ItemUid.fluff,
		title: "Pillow stuffing",
		description: "The pillow had a rich inner life. Now it's outside.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fluff-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.stone]: {
		uid: ItemUid.stone,
		title: "Stone",
		description: "A pile of wood alone does not make a proper firepit.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "stone-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
	[ItemUid.workshop]: {
		uid: ItemUid.workshop,
		title: "Camp",
		description: "Turns wood and stone into your first proper campfire.",
		ui: "default",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "workshop-art",
		},
		maxQueueSize: 1,
		lines: [
			{
				uid: "prepare-campfire",
				ui: "default",
				title: "Make a campfire",
				artwork: "fire-art",
				trigger: "manual",
				weight: 1,
				default: false,
				show: ConditionUid.always,
				hide: ConditionUid.never,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
				runtimeMs: 5000,
				input: [
					{
						type: "materials",
						query: {
							selector: {
								type: "item",
								itemUid: ItemUid.wood,
							},
							distance: "far",
						},
						mode: "consume",
						quantity: {
							min: 1,
							max: 1,
						},
					},
					{
						type: "materials",
						query: {
							selector: {
								type: "item",
								itemUid: ItemUid.stone,
							},
							distance: "far",
						},
						mode: "consume",
						quantity: {
							min: 1,
							max: 1,
						},
					},
				],
				outcome: [
					{
						weight: 1,
						enable: ConditionUid.always,
						disable: ConditionUid.never,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "item",
										itemUid: ItemUid.fire,
										quantity: {
											min: 1,
											max: 1,
										},
										placement: "drop",
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
		],
	},
	[ItemUid.woodlandPortal]: {
		uid: ItemUid.woodlandPortal,
		title: "Portal to the clearing",
		description: "There is more to explore beyond this portal.",
		ui: "direct",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "woodland-portal-art",
		},
		maxQueueSize: 1,
		lines: [
			{
				uid: "visit-woodland",
				ui: "default",
				title: "Go to the clearing",
				trigger: "manual",
				weight: 1,
				default: true,
				show: ConditionUid.always,
				hide: ConditionUid.never,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
				runtimeMs: 0,
				input: [],
				outcome: [
					{
						weight: 1,
						enable: ConditionUid.always,
						disable: ConditionUid.never,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "space",
										space: {
											type: "space",
											spaceUid: TutorialPortal.woodlandSpaceUid,
										},
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
		],
	},
	[ItemUid.returnPortal]: {
		uid: ItemUid.returnPortal,
		title: "Portal to the campfire",
		description: "The way back. The campfire will wait for you.",
		ui: "direct",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "return-portal-art",
		},
		maxQueueSize: 1,
		lines: [
			{
				uid: "return-to-campfire",
				ui: "default",
				title: "Return to the campfire",
				trigger: "manual",
				weight: 1,
				default: true,
				show: ConditionUid.always,
				hide: ConditionUid.never,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
				runtimeMs: 0,
				input: [],
				outcome: [
					{
						weight: 1,
						enable: ConditionUid.always,
						disable: ConditionUid.never,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "space",
										space: {
											type: "space",
											spaceUid: TutorialPortal.campSpaceUid,
										},
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
		],
	},
	[ItemUid.fawn]: {
		uid: ItemUid.fawn,
		title: "Fawn",
		description: "Someone came to welcome you. Or they are just waiting for a snack.",
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fawn-art",
		},
		maxQueueSize: 1,
		lines: [],
	},
} satisfies Record<(typeof ItemUid)[keyof typeof ItemUid], ItemSchema.Type>;

const config = {
	meta: {
		id: "tutorial-sketch",
		title: "First discoveries",
		board: {
			width: 7,
			height: 5,
		},
	},
	resources: {
		hero: "camp-art",
	},
	materials: Object.values(ItemUid).map((uid) => ({
		uid: `${uid}-art`,
		title: items[uid].title,
		artworkUid: `${uid}-art`,
	})),
	atmospheres: [
		{
			uid: "atmosphere:default",
			title: "Default",
			lighting: structuredClone(DefaultAtmosphereLighting),
		},
	],
	cursors: {},
	ruleSets: [
		{
			uid: "tutorial:ruleset:always",
			title: "Always",
			rules: [
				{
					type: "constant",
					value: true,
					not: false,
				},
			],
		},
		{
			uid: "tutorial:ruleset:never",
			title: "Never",
			rules: [
				{
					type: "constant",
					value: false,
					not: false,
				},
			],
		},
	],
	conditions: [
		{
			uid: ConditionUid.always,
			title: "Always",
			ruleSets: [
				{
					ruleSetUid: "tutorial:ruleset:always",
					not: false,
				},
			],
		},
		{
			uid: ConditionUid.never,
			title: "Never",
			ruleSets: [
				{
					ruleSetUid: "tutorial:ruleset:never",
					not: false,
				},
			],
		},
	],
	influences: [],
	items,
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "axe-example" as const,
			title: "Axe and log",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.axe,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.log,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "fire-example" as const,
			title: "Spark and fire",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.flint,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.camp,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "puppy-example" as const,
			title: "Puppy exploring",
			width: 7,
			height: 5,
			board: [
				{
					x: 3,
					y: 2,
					itemUid: ItemUid.puppy,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "puppy-play-example" as const,
			title: "Puppy and pillow",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.puppy,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.pillow,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "production-example" as const,
			title: "Camp",
			width: 13,
			height: 7,
			board: [
				{
					x: 6,
					y: 3,
					itemUid: ItemUid.workshop,
				},
				{
					x: 4,
					y: 3,
					itemUid: ItemUid.wood,
				},
				{
					x: 8,
					y: 3,
					itemUid: ItemUid.stone,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: TutorialPortal.campSpaceUid,
			title: "By the campfire",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.fire,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.woodlandPortal,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: TutorialPortal.woodlandSpaceUid,
			title: "Forest clearing",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.returnPortal,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.fawn,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "axe-example",
		initialSpaceUids: [
			"axe-example",
		],
	},
} satisfies GameConfigSchema.Type;

const slots = readPackTranslationSlotsFn(prepareGameConfigFn(config));
const translateSlotsFn = (dictionary: Readonly<Record<string, string>>) =>
	slots.flatMap(({ target, value }) => {
		const translation = dictionary[value];
		return translation === undefined
			? []
			: [
					{
						target,
						value,
						translation,
					},
				];
	});

/** Authored practice data is checked by TypeScript against the canonical engine output types. */
export const TutorialConfig = {
	...config,
	translations: {
		cs: translateSlotsFn(bundledTranslations.cs),
		"zh-Hans": translateSlotsFn(bundledTranslations["zh-Hans"]),
	},
} satisfies GameConfigSchema.Type;
