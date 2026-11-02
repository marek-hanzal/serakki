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

const toolReturnLineFn = (uid: string): ItemSchema.Type["lines"][number] => ({
	uid,
	title: "Dragged interaction",
	enable: ConditionUid.always,
	disable: ConditionUid.never,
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
							subject: "self",
							placement: "drop",
							enable: ConditionUid.always,
							disable: ConditionUid.never,
						},
					],
				},
			],
		},
	],
});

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
const logic = {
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
} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions" | "influences">;

const items = {
	[ItemUid.axe]: {
		...logic,
		uid: ItemUid.axe,
		title: "Axe",
		description: "Drag the axe onto the log. You keep the axe.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "axe-art",
		},
		lines: [
			...[],
			{
				uid: "interaction-line:cb70162a8ae3194597d9d417:target",
				title: "Target interaction",
				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										type: "replace",
										itemUid: ItemUid.wood,
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
			toolReturnLineFn("interaction-line:cb70162a8ae3194597d9d417:dragged"),
		],
		interactions: [
			{
				uid: "interaction:cb70162a8ae3194597d9d417",
				on: "apply",
				first: "target",
				selector: {
					type: "item",
					itemUid: ItemUid.log,
				},
				dragged: [
					{
						lineUid: "interaction-line:cb70162a8ae3194597d9d417:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:cb70162a8ae3194597d9d417:target",
						weight: 1,
					},
				],
			},
		],
	},
	[ItemUid.log]: {
		...logic,
		uid: ItemUid.log,
		title: "Log",
		description: "Wood for the fire. Split it with the axe first.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "log-art",
		},
		lines: [],
	},
	[ItemUid.wood]: {
		...logic,
		uid: ItemUid.wood,
		title: "Firewood",
		description: "Much more willing to burn now.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "wood-art",
		},
		lines: [],
	},
	[ItemUid.flint]: {
		...logic,
		uid: ItemUid.flint,
		title: "Fire starter",
		description: "Drag the fire starter onto the prepared firepit.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "flint-art",
		},
		lines: [
			...[],
			{
				uid: "interaction-line:11f39633032b9647763d383b:target",
				title: "Target interaction",
				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										type: "replace",
										itemUid: ItemUid.fire,
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
			toolReturnLineFn("interaction-line:11f39633032b9647763d383b:dragged"),
		],
		interactions: [
			{
				uid: "interaction:11f39633032b9647763d383b",
				on: "apply",
				first: "target",
				selector: {
					type: "item",
					itemUid: ItemUid.camp,
				},
				dragged: [
					{
						lineUid: "interaction-line:11f39633032b9647763d383b:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:11f39633032b9647763d383b:target",
						weight: 1,
					},
				],
			},
		],
	},
	[ItemUid.camp]: {
		...logic,
		uid: ItemUid.camp,
		title: "Prepared firepit",
		description: "The wood is ready. All it needs is a spark.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "camp-art",
		},
		lines: [],
	},
	[ItemUid.fire]: {
		...logic,
		uid: ItemUid.fire,
		title: "Campfire",
		description: "Some warmth. And your first discovery.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fire-art",
		},
		lines: [],
	},
	[ItemUid.puppy]: {
		...logic,
		uid: ItemUid.puppy,
		title: "Curious puppy",
		description: "Can't sit still. Grab it and it will wait to see where you put it.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "puppy-art",
		},
		moves: [
			{
				uid: "puppy-wander-profile",
				title: "Wander",
				weight: 1,
				enable: ConditionUid.always,
				disable: ConditionUid.never,
			},
		],
		interval: {
			intervalMs: 2800,
			lines: [
				{
					lineUid: "puppy-wander",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "puppy-wander",
				title: "Explore the surroundings",

				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
		...logic,
		uid: ItemUid.pillow,
		title: "Pillow",
		description: "Soft. Fluffy. Somewhat endangered in the presence of a puppy.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "pillow-art",
		},
		lines: [
			...[],
			{
				uid: "interaction-line:c03080739c523d3eaea168ba:target",
				title: "Target interaction",
				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										type: "replace",
										itemUid: ItemUid.playfulPuppy,
										enable: ConditionUid.always,
										disable: ConditionUid.never,
									},
								],
							},
						],
					},
				],
			},
			{
				uid: "interaction-line:c03080739c523d3eaea168ba:dragged",
				title: "Dragged interaction",
				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										type: "remove",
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
		interactions: [
			{
				uid: "interaction:c03080739c523d3eaea168ba",
				on: "apply",
				first: "dragged",
				selector: {
					type: "item",
					itemUid: ItemUid.puppy,
				},
				dragged: [
					{
						lineUid: "interaction-line:c03080739c523d3eaea168ba:dragged",
						weight: 1,
					},
				],
				receiver: [
					{
						lineUid: "interaction-line:c03080739c523d3eaea168ba:target",
						weight: 1,
					},
				],
			},
		],
	},
	[ItemUid.playfulPuppy]: {
		...logic,
		uid: ItemUid.playfulPuppy,
		title: "Puppy with a pillow",
		description: "Well, that took all of two seconds.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "playful-puppy-art",
		},
		lifetime: {
			durationMs: 2000,
			lines: [
				{
					lineUid: "puppy-finish-playing",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "puppy-finish-playing",
				title: "Finish the masterpiece",

				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										subject: "item",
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
										subject: "item",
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
		...logic,
		uid: ItemUid.fluff,
		title: "Pillow stuffing",
		description: "The pillow had a rich inner life. Now it's outside.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fluff-art",
		},
		lines: [],
	},
	[ItemUid.stone]: {
		...logic,
		uid: ItemUid.stone,
		title: "Stone",
		description: "A pile of wood alone does not make a proper firepit.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "stone-art",
		},
		lines: [],
	},
	[ItemUid.workshop]: {
		...logic,
		uid: ItemUid.workshop,
		title: "Camp",
		description: "Turns wood and stone into your first proper campfire.",
		ui: "production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "workshop-art",
		},
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "production:prepare-campfire",
					artwork: "fire-art",
					lineUid: "prepare-campfire",
					runtimeMs: 5000,
					default: false,
					ui: "default",
					show: ConditionUid.always,
					hide: ConditionUid.never,
				},
			],
		},
		lines: [
			{
				uid: "prepare-campfire",
				title: "Make a campfire",

				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
										subject: "item",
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
		...logic,
		uid: ItemUid.woodlandPortal,
		title: "Portal to the clearing",
		description: "There is more to explore beyond this portal.",
		ui: "simple-production",
		trigger: "default-production",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "woodland-portal-art",
		},
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "production:visit-woodland",
					lineUid: "visit-woodland",
					runtimeMs: 0,
					default: true,
					ui: "default",
					show: ConditionUid.always,
					hide: ConditionUid.never,
				},
			],
		},
		lines: [
			{
				uid: "visit-woodland",
				title: "Go to the clearing",

				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
		...logic,
		uid: ItemUid.returnPortal,
		title: "Portal to the campfire",
		description: "The way back. The campfire will wait for you.",
		ui: "simple-production",
		trigger: "default-production",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "return-portal-art",
		},
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: "production:return-to-campfire",
					lineUid: "return-to-campfire",
					runtimeMs: 0,
					default: true,
					ui: "default",
					show: ConditionUid.always,
					hide: ConditionUid.never,
				},
			],
		},
		lines: [
			{
				uid: "return-to-campfire",
				title: "Return to the campfire",

				enable: ConditionUid.always,
				disable: ConditionUid.never,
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
		...logic,
		uid: ItemUid.fawn,
		title: "Fawn",
		description: "Someone came to welcome you. Or they are just waiting for a snack.",
		ui: "simple-production",
		trigger: "open",
		progress: "default",
		artwork: {
			scale: 1,
			materialUid: "fawn-art",
		},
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

	items,
	spaces: [
		{
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
			ruleSets: [],
			conditions: [],
			lines: [],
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
