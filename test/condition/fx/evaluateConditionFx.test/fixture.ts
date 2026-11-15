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
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import {
	boardFn,
	itemFn,
	ownerDefinition,
	runtimeFn,
	water,
	QueryTestUids,
	QueryRuntimeIds,
} from "~test/item-query/fx/queryFx.snapshot.test/fixture";

export const ConditionTestUids = {
	charge: 601,
	dark: 301,
	point: 1301,
	hero: 403,
	pass: 1001,
	fail: 1002,
	silent: 1003,
	world: 1004,
	night: 1005,
	exact: 1006,
	orSuccess: 1007,
	orFailure: 1008,
	noFallback: 1009,
	preflight: 1010,
	passGroup: 1101,
	failGroup: 1102,
	silentGroup: 1103,
	worldGroup: 1104,
	nightGroup: 1105,
	exactGroup: 1106,
	orSuccessGroup: 1111,
	orFailureGroup: 1112,
	noFallbackGroup: 1113,
	preflightGroup: 1114,
	orSuccessPass: 1121,
	orSuccessFail: 1122,
	orSuccessSilent: 1123,
	orFailurePass: 1131,
	orFailureFail: 1132,
	noFallbackSilent: 1141,
	noFallbackPass: 1142,
	preflightSilent: 1151,
	preflightWorld: 1152,
} as const;
export const ConditionRuntimeIds = {
	visible: 2001,
	top: 2002,
} as const;

export const origin = boardFn();
const away = QueryRuntimeIds.away;
const equippedWater = ItemSchema.parse({
	...water,
	counters: [
		{
			uid: ConditionTestUids.charge,
			min: 0,
			initial: 1,
		},
	],
});
const config = GameConfigSchema.parse({
	groups: [],
	counters: [
		{
			uid: ConditionTestUids.charge,
			title: "Charge",
		},
	],
	meta: {
		id: "condition-test",
		title: "Conditions",
		defaultSpaceSize: {
			width: 3,
			height: 1,
		},
	},
	resources: {
		hero: ConditionTestUids.hero,
	},
	cursors: {},
	materials: [
		createTestMaterial(QueryTestUids.material, QueryTestUids.artwork),
	],
	atmospheres: [
		{
			uid: ConditionTestUids.dark,
			title: "Dark",
			lighting: {
				shadowCapacity: 1,
				phases: [
					{
						uid: ConditionTestUids.point,
						title: "All day",
						time: 0,
						blend: {
							duration: 0,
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
			uid: QueryTestUids.home,
			title: "Home",
			atmosphereUid: ConditionTestUids.dark,
			width: 3,
			height: 1,
			board: [],
		},
		{
			uid: QueryTestUids.away,
			title: "Away",
			atmosphereUid: ConditionTestUids.dark,
			width: 3,
			height: 1,
			board: [],
		},
	],
	start: {
		time: 0,
		currentSpaceUid: QueryTestUids.home,
		initialSpaceUids: [
			QueryTestUids.home,
			QueryTestUids.away,
		],
	},
	items: {
		[QueryTestUids.water]: equippedWater,
		[QueryTestUids.owner]: ownerDefinition,
	},
});

// These exact synthetic snapshots exercise read semantics, not engine admission or publication.
export const snapshot = {
	...runtimeFn([
		{
			...itemFn(ConditionRuntimeIds.visible, origin, equippedWater),
			counters: {
				[ConditionTestUids.charge]: {
					min: 0,
					value: 1,
				},
			},
		},
		itemFn(ConditionRuntimeIds.top, boardFn(1), ownerDefinition),
	]),
	time: 0,
	currentSpace: away,
	spaces: [
		{
			id: origin.space,
			ownerId: 0,
			creatingDef: QueryTestUids.home,
			activeDef: QueryTestUids.home,
		},
		{
			id: away,
			ownerId: 0,
			creatingDef: QueryTestUids.away,
			activeDef: QueryTestUids.away,
		},
	],
};

const query = {
	selector: {
		type: "item",
		itemUid: QueryTestUids.water,
	},
	distance: "self",
};
const ruleSets = ConditionSchema.shape.root.array().parse([
	{
		type: "group" as const,
		operator: "and" as const,
		uid: ConditionTestUids.passGroup,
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
		uid: ConditionTestUids.failGroup,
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
		uid: ConditionTestUids.silentGroup,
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
		uid: ConditionTestUids.worldGroup,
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
				type: "in-space",
				spaceUid: QueryTestUids.home,
			},
			{
				type: "time",
				min: 1320,
				max: 360,
			},
			{
				type: "counter",
				counterUid: ConditionTestUids.charge,
				min: 1,
			},
		],
	},
	{
		type: "group" as const,
		operator: "and" as const,
		uid: ConditionTestUids.nightGroup,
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
		uid: ConditionTestUids.exactGroup,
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
	uid: QueryTestUids.owner,
	conditions: ConditionSchema.array().parse([
		{
			uid: ConditionTestUids.pass,
			title: "Pass",
			root: ruleSets[0]!,
		},
		{
			uid: ConditionTestUids.fail,
			title: "Fail",
			root: ruleSets[1]!,
		},
		{
			uid: ConditionTestUids.silent,
			title: "Silent",
			root: ruleSets[2]!,
		},
		{
			uid: ConditionTestUids.world,
			title: "World",
			root: ruleSets[3]!,
		},
		{
			uid: ConditionTestUids.night,
			title: "Night",
			root: ruleSets[4]!,
		},
		{
			uid: ConditionTestUids.exact,
			title: "Exact",
			root: ruleSets[5]!,
		},

		{
			uid: ConditionTestUids.orSuccess,
			title: "OR success",
			root: {
				type: "group",
				uid: ConditionTestUids.orSuccessGroup,
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[0],
						uid: ConditionTestUids.orSuccessPass,
						not: true,
					},
					{
						...ruleSets[1],
						uid: ConditionTestUids.orSuccessFail,
						not: true,
					},
					{
						...ruleSets[2],
						uid: ConditionTestUids.orSuccessSilent,
						not: false,
					},
				],
			},
		},
		{
			uid: ConditionTestUids.orFailure,
			title: "OR failure",
			root: {
				type: "group",
				uid: ConditionTestUids.orFailureGroup,
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[0],
						uid: ConditionTestUids.orFailurePass,
						not: true,
					},
					{
						...ruleSets[1],
						uid: ConditionTestUids.orFailureFail,
						not: false,
					},
				],
			},
		},
		{
			uid: ConditionTestUids.noFallback,
			title: "No fallback",
			root: {
				type: "group",
				uid: ConditionTestUids.noFallbackGroup,
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[2],
						uid: ConditionTestUids.noFallbackSilent,
						not: false,
					},
					{
						...ruleSets[0],
						uid: ConditionTestUids.noFallbackPass,
						not: false,
					},
				],
			},
		},
		{
			uid: ConditionTestUids.preflight,
			title: "Preflight",
			root: {
				type: "group",
				uid: ConditionTestUids.preflightGroup,
				title: "",
				operator: "or",
				children: [
					{
						...ruleSets[2],
						uid: ConditionTestUids.preflightSilent,
						not: false,
					},
					{
						...ruleSets[3],
						uid: ConditionTestUids.preflightWorld,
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
