import { Effect } from "effect";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { ConditionPlansFx } from "~/condition/context/ConditionPlansFx";
import { compileConditionPlansFn } from "~/condition/fn/compileConditionPlansFn";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	boardFn,
	itemFn,
	ownerDefinition,
	runtimeFn,
	water,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";

export const origin = boardFn();
const away = readSpaceInstanceIdFn({
	spaceUid: "away",
});
const litWater = ItemSchema.parse({
	...water,
	counters: [
		{
			uid: "charge",
			title: "Charge",
			min: 0,
			initial: 1,
		},
	],
	lighting: {
		shadow: false,
		shadowOffset: {
			x: 0,
			y: 0,
		},
		occlusionColor: "#FFFFFF",
		source: {
			color: "#FFFFFF",
			intensity: 2,
			radius: 4,
			saturation: 1,
			itemTint: {
				color: "#FFFFFF",
				strength: 0,
			},
		},
	},
});
const config = GameConfigSchema.parse({
	meta: {
		id: "condition-test",
		title: "Conditions",
		defaultSpaceSize: {
			width: 3,
			height: 1,
		},
	},
	resources: {
		hero: "hero",
	},
	cursors: {},
	materials: [
		createTestMaterial("artwork:water", "water"),
		createTestMaterial("artwork:owner", "owner"),
	],
	atmospheres: [
		{
			uid: "dark",
			title: "Dark",
			lighting: {
				shadowCapacity: 1,
				frames: [
					{
						uid: "point-0",
						title: "All day",
						time: 0,
						blend: {
							duration: 0,
							angle: null,
							irregularity: 0,
						},
						frame: {
							maxBrightness: 0.5,
							bloom: 0,
							saturation: 1,
							board: {
								color: "#FFFFFF",
								intensity: 0,
							},
							items: {
								color: "#FFFFFF",
								intensity: 0,
							},
						},
					},
				],
			},
		},
	],
	spaces: [
		{
			uid: "home",
			title: "Home",
			atmosphereUid: "dark",
			width: 3,
			height: 1,
			board: [],
		},
		{
			uid: "away",
			title: "Away",
			atmosphereUid: "dark",
			width: 3,
			height: 1,
			board: [],
		},
	],
	start: {
		time: 0,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
			"away",
		],
	},
	items: {
		water: litWater,
		owner: ownerDefinition,
	},
});

// These exact synthetic snapshots exercise read semantics, not engine admission or publication.
export const snapshot = {
	...runtimeFn([
		{
			...itemFn("visible", origin, litWater),
			counters: {
				charge: {
					value: 1,
				},
			},
		},
		itemFn("top", boardFn(1), ownerDefinition),
	]),
	time: 0,
	currentSpace: away,
	spaceUidByInstance: {
		[origin.space]: "home",
		[away]: "away",
	},
};

const query = {
	selector: {
		type: "item",
		itemUid: "water",
	},
	distance: "self",
};
const ruleSets = ConditionSchema.shape.root.array().parse([
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "pass",
		title: "Pass",
		children: [
			{
				type: "time",
				min: 600,
				max: 900,
				not: true,
				hint: "Observed false",
			},
			{
				type: "time",
				min: 0,
				max: 360,
				hint: "Later pass",
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "fail",
		title: "Fail",
		children: [
			{
				type: "time",
				min: 0,
				max: 360,
				hint: "First pass",
			},
			{
				type: "time",
				min: 0,
				max: 360,
				not: true,
				hint: "Observed true",
			},
			{
				type: "time",
				min: 600,
				max: 900,
				hint: "Later failure",
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "silent",
		title: "Silent",
		children: [
			{
				type: "time",
				min: 0,
				max: 360,
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "world",
		title: "Frozen facts",
		children: [
			{
				type: "time",
				min: 0,
				max: 360,
				hint: "Frozen facts",
			},
			{
				type: "range",
				min: 1,
				query,
			},
			{
				type: "range",
				query,
				min: 1,
				max: 1,
			},
			{
				type: "range",
				query,
				min: 1,
				max: 1,
			},
			{
				type: "illumination",
				min: 2,
				max: 2,
			},
			{
				type: "light-color",
				color: "#FFFFFF",
				tolerance: 0,
			},
			{
				type: "time",
				min: 1320,
				max: 360,
			},
			{
				type: "counter",
				counterUid: "charge",
				min: 1,
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "night",
		title: "Night",
		children: [
			{
				type: "time",
				min: 1320,
				max: 360,
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: "exact",
		title: "Exact",
		children: [
			{
				type: "time",
				min: 360.25,
				max: 360.25,
			},
		],
	},
]);
export const logicDefinitions = {
	uid: "owner",
	conditions: ConditionSchema.array().parse([
		...ruleSets
			.filter((node) => node.type === "group")
			.map((group) => ({
				uid: group.uid,
				title: group.title,
				root: group,
			})),
		{
			uid: "or-success",
			title: "OR success",
			root: {
				type: "group",
				uid: "or-success" + ":alternatives",
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[0],
						not: true,
					},
					{
						...ruleSets[1],
						not: true,
					},
					{
						...ruleSets[2],
						not: false,
					},
				],
			},
		},
		{
			uid: "or-failure",
			title: "OR failure",
			root: {
				type: "group",
				uid: "or-failure" + ":alternatives",
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[0],
						not: true,
					},
					{
						...ruleSets[1],
						not: false,
					},
				],
			},
		},
		{
			uid: "no-fallback",
			title: "No fallback",
			root: {
				type: "group",
				uid: "no-fallback" + ":alternatives",
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[2],
						not: false,
					},
					{
						...ruleSets[0],
						not: false,
					},
				],
			},
		},
		{
			uid: "preflight",
			title: "Preflight",
			root: {
				type: "group",
				uid: "preflight" + ":alternatives",
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[2],
						not: false,
					},
					{
						...ruleSets[3],
						not: false,
					},
				],
			},
		},
	]),
};

const prepared = prepareGameConfigFn(config);
const owner = prepared.itemById.get(logicDefinitions.uid);
if (owner === undefined) throw new Error("Missing fixture owner.");
export const logicConfig = {
	...prepared,
	itemById: new Map([
		...prepared.itemById,
		[
			owner.uid,
			{
				...owner,
				...logicDefinitions,
			},
		],
	]),
};
const conditionPlans = compileConditionPlansFn(logicConfig);

export const evaluateFx = (
	props: evaluateConditionFx.Props,
	prepared: GameConfig,
	read: Effect.Effect<RuntimeSchema.Type> = Effect.succeed(snapshot),
) =>
	evaluateConditionFx(props).pipe(
		Effect.provideService(ConditionPlansFx, conditionPlans),
		Effect.provideService(GameConfigFx, prepared),
		Effect.provideService(RuntimeFx, {
			read,
		}),
	);
