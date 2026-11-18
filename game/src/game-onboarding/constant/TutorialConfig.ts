import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import type { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { TutorialMaterialBakes } from "~/game-onboarding/constant/TutorialMaterialBakes";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import bundledTranslations from "~/game-language/translations.json";
import { readPackTranslationSlotsFn } from "~/pack-translation/fn/readPackTranslationSlotsFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";

const ToolReturnOutcome = {
	type: "sequence",
	outcome: [
		{
			type: "item",
			subject: "self",
			placement: "drop",
		},
	],
} satisfies InteractionBranchSchema.Type;

const ItemUid = TutorialUid.item;
const logic = {
	conditions: [],
} satisfies Pick<ItemSchema.Type, "conditions">;

const items = {
	[ItemUid.axe.uid]: {
		...logic,
		uid: ItemUid.axe.uid,
		title: "Axe",
		description: "Drag the axe onto the log. You keep the axe.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.axe.material,
		},

		interactions: [
			{
				uid: TutorialUid.interaction.chop,
				on: "apply",
				selector: {
					type: "item",
					itemUid: ItemUid.log.uid,
				},
				dragged: ToolReturnOutcome,
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: ItemUid.wood.uid,
						},
					],
				},
			},
		],
	},
	[ItemUid.log.uid]: {
		...logic,
		uid: ItemUid.log.uid,
		title: "Log",
		description: "Wood for the fire. Split it with the axe first.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.log.material,
		},
	},
	[ItemUid.wood.uid]: {
		...logic,
		uid: ItemUid.wood.uid,
		title: "Firewood",
		description: "Much more willing to burn now.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.wood.material,
		},
	},
	[ItemUid.flint.uid]: {
		...logic,
		uid: ItemUid.flint.uid,
		title: "Fire starter",
		description: "Drag the fire starter onto the prepared firepit.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.flint.material,
		},

		interactions: [
			{
				uid: TutorialUid.interaction.ignite,
				on: "apply",
				selector: {
					type: "item",
					itemUid: ItemUid.camp.uid,
				},
				dragged: ToolReturnOutcome,
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: ItemUid.fire.uid,
						},
					],
				},
			},
		],
	},
	[ItemUid.camp.uid]: {
		...logic,
		uid: ItemUid.camp.uid,
		title: "Prepared firepit",
		description: "The wood is ready. All it needs is a spark.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.camp.material,
		},
	},
	[ItemUid.fire.uid]: {
		...logic,
		uid: ItemUid.fire.uid,
		title: "Campfire",
		description: "Some warmth. And your first discovery.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.fire.material,
		},
	},
	[ItemUid.puppy.uid]: {
		...logic,
		uid: ItemUid.puppy.uid,
		title: "Curious puppy",
		description: "Can't sit still. Grab it and it will wait to see where you put it.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.puppy.material,
		},
		interval: [
			{
				uid: TutorialUid.interval.wander,
				intervalMs: 2800,
				type: "sequence",
				outcome: [
					{
						type: "move",
					},
				],
			},
		],
	},
	[ItemUid.pillow.uid]: {
		...logic,
		uid: ItemUid.pillow.uid,
		title: "Pillow",
		description: "Soft. Fluffy. Somewhat endangered in the presence of a puppy.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.pillow.material,
		},

		interactions: [
			{
				uid: TutorialUid.interaction.play,
				on: "apply",
				selector: {
					type: "item",
					itemUid: ItemUid.puppy.uid,
				},
				dragged: {
					type: "sequence",
					outcome: [
						{
							type: "remove",
						},
					],
				},
				receiver: {
					type: "sequence",
					outcome: [
						{
							type: "replace",
							itemUid: ItemUid.playfulPuppy.uid,
						},
					],
				},
			},
		],
	},
	[ItemUid.playfulPuppy.uid]: {
		...logic,
		uid: ItemUid.playfulPuppy.uid,
		title: "Puppy with a pillow",
		description: "Well, that took all of two seconds.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.playfulPuppy.material,
		},
		interval: [
			{
				uid: TutorialUid.interval.scatter,
				intervalMs: 2000,
				type: "sequence",
				outcome: [
					{
						type: "replace",
						itemUid: ItemUid.puppy.uid,
					},
					{
						subject: "item",
						type: "item",
						itemUid: ItemUid.fluff.uid,
						quantity: {
							min: 1,
							max: 1,
						},
						placement: "drop",
					},
				],
			},
		],
	},
	[ItemUid.fluff.uid]: {
		...logic,
		uid: ItemUid.fluff.uid,
		title: "Pillow stuffing",
		description: "The pillow had a rich inner life. Now it's outside.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.fluff.material,
		},
	},
	[ItemUid.stone.uid]: {
		...logic,
		uid: ItemUid.stone.uid,
		title: "Stone",
		description: "A pile of wood alone does not make a proper firepit.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.stone.material,
		},
	},
	[ItemUid.workshop.uid]: {
		...logic,
		uid: ItemUid.workshop.uid,
		title: "Camp",
		description: "Turns wood and stone into your first proper campfire.",
		ui: "production",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.workshop.material,
		},
		production: {
			lines: [
				{
					uid: TutorialUid.production.campfire,
					artwork: ItemUid.fire.artwork,
					title: "Make a campfire",
					input: [
						{
							type: "materials",
							query: {
								selector: {
									type: "item",
									itemUid: ItemUid.wood.uid,
								},
								distance: "far",
							},
							quantity: 1,
						},
						{
							type: "materials",
							query: {
								selector: {
									type: "item",
									itemUid: ItemUid.stone.uid,
								},
								distance: "far",
							},
							quantity: 1,
						},
					],
					outcome: {
						type: "sequence",
						outcome: [
							{
								subject: "item",
								type: "item",
								itemUid: ItemUid.fire.uid,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
							},
						],
					},
					runtimeMs: 5000,
					ui: "default",
				},
			],
		},
	},
	[ItemUid.woodlandPortal.uid]: {
		...logic,
		uid: ItemUid.woodlandPortal.uid,
		title: "Portal to the clearing",
		description: "There is more to explore beyond this portal.",
		ui: "action",
		trigger: "action",
		artwork: {
			scale: 1,
			materialUid: ItemUid.woodlandPortal.material,
		},
		production: {
			lines: [
				{
					uid: TutorialUid.production.visitWoodland,
					title: "Go to the clearing",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: TutorialUid.space.portalWoodland,
								},
							},
						],
					},
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	},
	[ItemUid.returnPortal.uid]: {
		...logic,
		uid: ItemUid.returnPortal.uid,
		title: "Portal to the campfire",
		description: "The way back. The campfire will wait for you.",
		ui: "action",
		trigger: "action",
		artwork: {
			scale: 1,
			materialUid: ItemUid.returnPortal.material,
		},
		production: {
			lines: [
				{
					uid: TutorialUid.production.returnCamp,
					title: "Return to the campfire",
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "space",
								space: {
									type: "space",
									spaceUid: TutorialUid.space.portalCamp,
								},
							},
						],
					},
					runtimeMs: 0,
					ui: "default",
				},
			],
		},
	},
	[ItemUid.fawn.uid]: {
		...logic,
		uid: ItemUid.fawn.uid,
		title: "Fawn",
		description: "Someone came to welcome you. Or they are just waiting for a snack.",
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 1,
			materialUid: ItemUid.fawn.material,
		},
	},
} satisfies Record<(typeof ItemUid)[keyof typeof ItemUid]["uid"], ItemSchema.Type>;

const config = {
	groups: [],
	counters: [],
	meta: {
		id: "tutorial-sketch",
		title: "First discoveries",
		defaultSpaceSize: {
			width: 7,
			height: 5,
		},
	},
	resources: {
		hero: TutorialUid.heroImage,
	},
	materials: Object.values(ItemUid).map(({ uid, material, artwork }) => ({
		uid: material,
		title: items[uid].title,
		artworkUid: artwork,
		baked: TutorialMaterialBakes[artwork],
	})),
	atmospheres: [
		{
			uid: TutorialUid.atmosphere,
			title: "Default",
			lighting: structuredClone(DefaultAtmosphereLighting),
		},
	],
	cursors: {},

	items,
	spaces: [
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.axe,
			title: "Axe and log",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.axe.uid,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.log.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.fire,
			title: "Spark and fire",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.flint.uid,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.camp.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.puppy,
			title: "Puppy exploring",
			width: 7,
			height: 5,
			board: [
				{
					x: 3,
					y: 2,
					itemUid: ItemUid.puppy.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.puppyPlay,
			title: "Puppy and pillow",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.puppy.uid,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.pillow.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.production,
			title: "Camp",
			width: 13,
			height: 7,
			board: [
				{
					x: 6,
					y: 3,
					itemUid: ItemUid.workshop.uid,
				},
				{
					x: 4,
					y: 3,
					itemUid: ItemUid.wood.uid,
				},
				{
					x: 8,
					y: 3,
					itemUid: ItemUid.stone.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.portalCamp,
			title: "By the campfire",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.fire.uid,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.woodlandPortal.uid,
				},
			],
		},
		{
			atmosphereUid: TutorialUid.atmosphere,
			mask: [],
			uid: TutorialUid.space.portalWoodland,
			title: "Forest clearing",
			width: 7,
			height: 5,
			board: [
				{
					x: 2,
					y: 2,
					itemUid: ItemUid.returnPortal.uid,
				},
				{
					x: 4,
					y: 2,
					itemUid: ItemUid.fawn.uid,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: TutorialUid.space.axe,
		initialSpaceUids: [
			TutorialUid.space.axe,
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
