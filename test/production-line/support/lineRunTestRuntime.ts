import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const baseItem = ({ id }: { id: string }) => {
	return {
		uid: id,

		title: id,
		description: id,
		ui: "default" as const,
		progress: "default",
		artwork: {
			scale: 0.8,
			default: [
				`artwork:${id}`,
			],
		},
	} as const;
};

const existsWhen = (itemId: string) => {
	return {
		type: "exists" as const,
		query: {
			distance: "far" as const,
			selector: {
				type: "item" as const,
				itemUid: itemId,
			},
		},
	};
};

export const lineRunTestConfig = GameConfigSchema.parse({
	materials: [
		"workshop",
		"water",
		"permit",
		"booster",
		"adjuster",
		"floor",
		"blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:line-run",
		title: "Line run",
		board: {
			width: 5,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		workshop: {
			...baseItem({
				id: "workshop",
			}),

			maxQueueSize: 2,
			lines: [
				{
					uid: "line:workshop:build",
					title: "Build",
					description: "Build something.",
					show: false,
					enable: false,
					runtimeMs: 1_000,
					input: [
						{
							type: "materials",
							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "water",
								},
							},
							quantity: {
								min: 3,
								max: 3,
							},
						},
					],
					rules: [
						{
							type: "show",
							when: [
								existsWhen("permit"),
							],
						},
						{
							type: "hide",
							when: [
								existsWhen("blocker"),
							],
						},
						{
							type: "enable",
							when: [
								existsWhen("permit"),
							],
						},
						{
							type: "disable",
							when: [
								existsWhen("blocker"),
								existsWhen("blocker"),
							],
						},
						{
							type: "runtime:multiplier",
							when: [
								existsWhen("booster"),
							],
							multiplier: 0.5,
						},
						{
							type: "runtime:adjust",
							when: [
								existsWhen("adjuster"),
							],
							adjustMs: -400,
						},
						{
							type: "runtime:adjust",
							when: [
								existsWhen("floor"),
							],
							adjustMs: -200,
						},
					],
				},
			],
		},
		water: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "water",
			}),
		},
		permit: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "permit",
			}),
		},
		booster: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "booster",
			}),
		},
		adjuster: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "adjuster",
			}),
		},
		floor: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "floor",
			}),
		},
		blocker: {
			maxQueueSize: 1,
			lines: [],

			...baseItem({
				id: "blocker",
			}),
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "room-7",
			title: "room-7",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "room-8",
			title: "room-8",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
		{
			uid: "room-9",
			title: "room-9",
			width: 5,
			height: 2,
			atmosphereUid: "atmosphere:default",
			mask: [],
			board: [],
		},
	],
});

const ownerItem = {
	id: "runtime:workshop",
	item: lineRunTestConfig.items.workshop,
	location: {
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		position: {
			x: 0,
			y: 0,
		},
	},

	revision: "revision:owner",
} satisfies RuntimeItemSchema.Type;

const gridItem = ({
	id,
	itemId,
	x,
}: {
	id: string;
	itemId: "adjuster" | "blocker" | "booster" | "floor" | "permit";
	x: number;
}) => {
	return {
		id,
		item: lineRunTestConfig.items[itemId],
		location: {
			scope: "board" as const,
			space: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			position: {
				x,
				y: itemId === "blocker" ? 1 : 0,
			},
		},

		revision: `revision:${id}`,
	} satisfies RuntimeItemSchema.Type;
};

const bufferedWater = ({ id }: { id: string }) => {
	return {
		id,
		item: lineRunTestConfig.items.water,
		location: {
			scope: "input",
			ownerItemId: ownerItem.id,
			lineUid: "line:workshop:build",
			inputIndex: 0,
		},

		revision: `revision:${id}`,
	} satisfies RuntimeItemSchema.Type;
};

export const lineRunRuntime = ({
	adjuster = false,
	blocker = false,
	booster = false,
	floor = false,
	permit = false,
	water = 0,
}: {
	adjuster?: boolean;
	blocker?: boolean;
	booster?: boolean;
	floor?: boolean;
	permit?: boolean;
	water?: number;
}) => {
	const items: RuntimeItemSchema.Type[] = [
		ownerItem,
	];

	if (permit) {
		items.push(
			gridItem({
				id: "runtime:permit",
				itemId: "permit",
				x: 1,
			}),
		);
	}
	if (booster) {
		items.push(
			gridItem({
				id: "runtime:booster",
				itemId: "booster",
				x: 2,
			}),
		);
	}
	if (adjuster) {
		items.push(
			gridItem({
				id: "runtime:adjuster",
				itemId: "adjuster",
				x: 3,
			}),
		);
	}
	if (floor) {
		items.push(
			gridItem({
				id: "runtime:floor",
				itemId: "floor",
				x: 4,
			}),
		);
	}
	if (blocker) {
		items.push(
			gridItem({
				id: "runtime:blocker",
				itemId: "blocker",
				x: 0,
			}),
		);
	}
	for (let index = 0; index < water; index += 1) {
		items.push(
			bufferedWater({
				id: `runtime:water:${index}`,
			}),
		);
	}

	return {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: readSpaceInstanceIdFn({
			spaceUid: "home",
		}),
		spaceUidByInstance: {
			[readSpaceInstanceIdFn({
				spaceUid: "home",
			})]: "home",
		},
		items,
		jobs: [],

		jobQueue: [],
		defaultLineByOwnerItemId: {},
	} satisfies RuntimeSchema.Type;
};
