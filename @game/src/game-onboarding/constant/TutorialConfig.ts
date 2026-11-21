// long-file: 528 lines; one authored practice pack: its Items, Spaces and start stay one GameConfig literal checked against the canonical schema.
import { GameClock } from "~/game-time/constant/GameClock";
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

/** Every practice Item opens its Detail by default, has no conditions and shows its own material at unit scale. */
const itemFn = (
	{
		uid,
		material,
	}: {
		readonly uid: ItemSchema.Type["uid"];
		readonly material: number;
	},
	fields: Omit<ItemSchema.Type, "uid" | "conditions" | "trigger" | "artwork"> &
		Partial<Pick<ItemSchema.Type, "trigger">>,
): ItemSchema.Type => ({
	conditions: [],
	uid,
	trigger: "open",
	...fields,
	artwork: {
		scale: 1,
		materialUid: material,
	},
});

const items = {
	[ItemUid.axe.uid]: itemFn(ItemUid.axe, {
		title: "Axe",
		description: "Drag the axe onto the log. You keep the axe.",
		ui: "detail",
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
	}),
	[ItemUid.log.uid]: itemFn(ItemUid.log, {
		title: "Log",
		description: "Wood for the fire. Split it with the axe first.",
		ui: "detail",
	}),
	[ItemUid.wood.uid]: itemFn(ItemUid.wood, {
		title: "Firewood",
		description: "Much more willing to burn now.",
		ui: "detail",
	}),
	[ItemUid.flint.uid]: itemFn(ItemUid.flint, {
		title: "Fire starter",
		description: "Drag the fire starter onto the prepared firepit.",
		ui: "detail",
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
	}),
	[ItemUid.camp.uid]: itemFn(ItemUid.camp, {
		title: "Prepared firepit",
		description: "The wood is ready. All it needs is a spark.",
		ui: "detail",
	}),
	[ItemUid.fire.uid]: itemFn(ItemUid.fire, {
		title: "Campfire",
		description: "Some warmth. And your first discovery.",
		ui: "detail",
	}),
	[ItemUid.puppy.uid]: itemFn(ItemUid.puppy, {
		title: "Curious puppy",
		description: "Can't sit still. Grab it and it will wait to see where you put it.",
		ui: "detail",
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
	}),
	[ItemUid.pillow.uid]: itemFn(ItemUid.pillow, {
		title: "Pillow",
		description: "Soft. Fluffy. Somewhat endangered in the presence of a puppy.",
		ui: "detail",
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
	}),
	[ItemUid.playfulPuppy.uid]: itemFn(ItemUid.playfulPuppy, {
		title: "Puppy with a pillow",
		description: "Well, that took all of two seconds.",
		ui: "detail",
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
	}),
	[ItemUid.fluff.uid]: itemFn(ItemUid.fluff, {
		title: "Pillow stuffing",
		description: "The pillow had a rich inner life. Now it's outside.",
		ui: "detail",
	}),
	[ItemUid.stone.uid]: itemFn(ItemUid.stone, {
		title: "Stone",
		description: "A pile of wood alone does not make a proper firepit.",
		ui: "detail",
	}),
	[ItemUid.workshop.uid]: itemFn(ItemUid.workshop, {
		title: "Camp",
		description: "Turns wood and stone into your first proper campfire.",
		ui: "production",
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
	}),
	[ItemUid.woodlandPortal.uid]: itemFn(ItemUid.woodlandPortal, {
		title: "Portal to the clearing",
		description: "There is more to explore beyond this portal.",
		ui: "action",
		trigger: "action",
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
	}),
	[ItemUid.returnPortal.uid]: itemFn(ItemUid.returnPortal, {
		title: "Portal to the campfire",
		description: "The way back. The campfire will wait for you.",
		ui: "action",
		trigger: "action",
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
	}),
	[ItemUid.fawn.uid]: itemFn(ItemUid.fawn, {
		title: "Fawn",
		description: "Someone came to welcome you. Or they are just waiting for a snack.",
		ui: "detail",
	}),
} satisfies Record<(typeof ItemUid)[keyof typeof ItemUid]["uid"], ItemSchema.Type>;

/** Every practice Space uses the one Default atmosphere, no mask and a 7×5 board unless it says otherwise. */
const spaceFn = ({
	uid,
	title,
	size = {
		width: 7,
		height: 5,
	},
	board,
}: Pick<GameConfigSchema.Type["spaces"][number], "uid" | "title" | "board"> & {
	readonly size?: {
		readonly width: number;
		readonly height: number;
	};
}): GameConfigSchema.Type["spaces"][number] => ({
	atmosphereUid: TutorialUid.atmosphere,
	mask: [],
	uid,
	title,
	...size,
	board,
});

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
		spaceFn({
			uid: TutorialUid.space.axe,
			title: "Axe and log",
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
		}),
		spaceFn({
			uid: TutorialUid.space.fire,
			title: "Spark and fire",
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
		}),
		spaceFn({
			uid: TutorialUid.space.puppy,
			title: "Puppy exploring",
			board: [
				{
					x: 3,
					y: 2,
					itemUid: ItemUid.puppy.uid,
				},
			],
		}),
		spaceFn({
			uid: TutorialUid.space.puppyPlay,
			title: "Puppy and pillow",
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
		}),
		spaceFn({
			uid: TutorialUid.space.production,
			title: "Camp",
			size: {
				width: 13,
				height: 7,
			},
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
		}),
		spaceFn({
			uid: TutorialUid.space.portalCamp,
			title: "By the campfire",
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
		}),
		spaceFn({
			uid: TutorialUid.space.portalWoodland,
			title: "Forest clearing",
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
		}),
	],
	start: {
		timeOfDayMs: 12 * GameClock.HourMs,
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
