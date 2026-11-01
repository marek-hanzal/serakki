import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { constantConditions } from "~test/condition/support/constantConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

const itemFn = (uid: string) => ({
	uid,
	title: uid,
	description: uid,
	ui: "production",
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${uid}`,
	},
});
const factFn = (itemUid: string): RuleSchema.Type => ({
	type: "exists",
	not: false,
	query: {
		distance: "far",
		selector: {
			type: "item",
			itemUid,
		},
	},
});
const localLogic = {
	ruleSets: [
		...constantConditions.ruleSets,
		{
			uid: "ruleset:permit",
			title: "Permit",
			rules: [
				{
					...factFn("permit"),
					hintFalse: "Bring a permit.",
				},
			],
		},
		{
			uid: "ruleset:blocker",
			title: "Blocker",
			rules: [
				{
					...factFn("blocker"),
					hintTrue: "Remove the blocker.",
				},
			],
		},
	],
	conditions: [
		...constantConditions.conditions,
		{
			uid: "condition:permit",
			title: "Permit",
			ruleSets: [
				{
					ruleSetUid: "ruleset:permit",
					not: false,
				},
			],
		},
		{
			uid: "condition:blocker",
			title: "Blocker",
			ruleSets: [
				{
					ruleSetUid: "ruleset:blocker",
					not: false,
				},
			],
		},
	],
	influences: [
		{
			uid: "influence:adjust",
			title: "Fixed time",
			conditionUid: "condition:always",
			modifier: {
				type: "duration-adjustment",
				adjustMs: 101,
			},
		},
		{
			uid: "influence:half",
			title: "Half time",
			conditionUid: "condition:permit",
			modifier: {
				type: "duration-multiplier",
				multiplier: 0.5,
			},
		},
		{
			uid: "influence:third",
			title: "Further reduction",
			conditionUid: "condition:permit",
			modifier: {
				type: "duration-multiplier",
				multiplier: 0.333,
			},
		},
		{
			uid: "influence:inactive",
			title: "Inactive change",
			conditionUid: "condition:never",
			modifier: {
				type: "duration-multiplier",
				multiplier: Number.MAX_VALUE,
			},
		},
		{
			uid: "influence:extreme-a",
			title: "Extreme A",
			conditionUid: "condition:always",
			modifier: {
				type: "duration-multiplier",
				multiplier: Number.MAX_VALUE,
			},
		},
		{
			uid: "influence:extreme-b",
			title: "Extreme B",
			conditionUid: "condition:always",
			modifier: {
				type: "duration-multiplier",
				multiplier: Number.MAX_VALUE,
			},
		},
		{
			uid: "influence:subtract",
			title: "Shorten time",
			conditionUid: "condition:always",
			modifier: {
				type: "duration-adjustment",
				adjustMs: -2000,
			},
		},
	],
} satisfies Pick<ItemSchema.Type, "ruleSets" | "conditions" | "influences">;

export const lineRunTestConfig = GameConfigSchema.parse({
	materials: [
		"workshop",
		"water",
		"permit",
		"blocker",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			uid: "atmosphere:default",
			title: "Default",
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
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
			...constantConditions,
			...itemFn("workshop"),
			lines: [
				{
					uid: "line:workshop:build",
					title: "Build",
					description: "Build something.",
					enable: "condition:permit",
					disable: "condition:blocker",
					input: [
						{
							type: "materials",
							query: {
								distance: "far",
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
				},
			],
			production: {
				maxQueueSize: 2,
				lines: [
					{
						uid: "line:workshop:build",
						lineUid: "line:workshop:build",
						runtimeMs: 1000,
						default: false,
						ui: "default",
						show: "condition:permit",
						hide: "condition:blocker",
						influences: [
							"influence:adjust",
							"influence:half",
							"influence:third",
							"influence:inactive",
						],
					},
				],
			},

			...localLogic,
		},
		water: {
			...constantConditions,
			...itemFn("water"),
			lines: [],

			...localLogic,
		},
		permit: {
			...constantConditions,
			...itemFn("permit"),
			lines: [],

			...localLogic,
		},
		blocker: {
			...constantConditions,
			...itemFn("blocker"),
			lines: [],

			...localLogic,
		},
	},
	spaces: [
		"home",
		"room-7",
		"room-8",
		"room-9",
	].map((uid) => ({
		uid,
		title: uid,
		width: 5,
		height: 2,
		atmosphereUid: "atmosphere:default",
		mask: [],
		board: [],
	})),
});

export const lineRunRuntime = ({
	blocker = false,
	permit = false,
	water = 0,
}: {
	blocker?: boolean;
	permit?: boolean;
	water?: number;
}) => {
	const space = readSpaceInstanceIdFn({
		spaceUid: "home",
	});
	const items: RuntimeItemSchema.Type[] = [
		{
			id: "runtime:workshop",
			item: lineRunTestConfig.items.workshop,
			location: {
				scope: "board",
				space,
				position: {
					x: 0,
					y: 0,
				},
			},
			revision: "revision:owner",
		},
	];
	if (permit)
		items.push({
			id: "runtime:permit",
			item: lineRunTestConfig.items.permit,
			location: {
				scope: "board",
				space,
				position: {
					x: 1,
					y: 0,
				},
			},
			revision: "revision:permit",
		});
	if (blocker)
		items.push({
			id: "runtime:blocker",
			item: lineRunTestConfig.items.blocker,
			location: {
				scope: "board",
				space,
				position: {
					x: 0,
					y: 1,
				},
			},
			revision: "revision:blocker",
		});
	for (let index = 0; index < water; index += 1)
		items.push({
			id: `runtime:water:${index}`,
			item: lineRunTestConfig.items.water,
			location: {
				scope: "input",
				ownerItemId: "runtime:workshop",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:workshop:build",
				}),
				inputIndex: 0,
			},
			revision: `revision:water:${index}`,
		});
	return {
		cheats: {
			enabled: false,
			everEnabled: false,
			speedUpGameplay: false,
		},
		time: 720,
		currentSpace: space,
		spaceUidByInstance: {
			[space]: "home",
		},
		items,
		jobs: [],
		jobQueue: [],
		defaultProductionByOwnerItemId: {},
	} satisfies RuntimeSchema.Type;
};
