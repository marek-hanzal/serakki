import { Effect } from "effect";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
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
		board: {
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
			uid: "clock",
			title: "Clock",
			lighting: DefaultAtmosphereLighting,
		},
		{
			uid: "dark",
			title: "Dark",
			lighting: {
				type: "off",
				maxBrightness: 0.5,
				shadowCapacity: 1,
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
		itemFn("visible", origin, litWater),
		itemFn("top", boardFn(1), ownerDefinition),
		itemFn(
			"sleeping",
			{
				scope: "stack",
				ownerItemId: "top",
			},
			litWater,
		),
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
export const logicDefinitions = {
	uid: "owner",
	ruleSets: RuleSetSchema.array().parse([
		{
			uid: "pass",
			title: "Pass",
			rules: [
				{
					type: "constant",
					value: false,
					not: true,
					hintFalse: "Observed false",
				},
				{
					type: "constant",
					value: true,
					hintTrue: "Later pass",
				},
			],
		},
		{
			uid: "fail",
			title: "Fail",
			rules: [
				{
					type: "constant",
					value: true,
					hintTrue: "First pass",
				},
				{
					type: "constant",
					value: true,
					not: true,
					hintTrue: "Observed true",
				},
				{
					type: "constant",
					value: false,
					hintFalse: "Later failure",
				},
			],
		},
		{
			uid: "silent",
			title: "Silent",
			rules: [
				{
					type: "constant",
					value: true,
				},
			],
		},
		{
			uid: "world",
			title: "Frozen facts",
			rules: [
				{
					type: "constant",
					value: true,
					hintTrue: "Frozen facts",
				},
				{
					type: "exists",
					query,
				},
				{
					type: "count",
					query,
					count: 1,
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
					type: "in-stack",
				},
				{
					type: "time-fact",
					atmosphereUid: "clock",
					fact: "night",
				},
				{
					type: "time-fact",
					atmosphereUid: "clock",
					fact: "midnight",
				},
			],
		},
		{
			uid: "night",
			title: "Night",
			rules: [
				{
					type: "time",
					min: 1320,
					max: 360,
				},
			],
		},
		{
			uid: "exact",
			title: "Exact",
			rules: [
				{
					type: "time",
					min: 360.25,
					max: 360.25,
				},
			],
		},
	]),
	conditions: ConditionSchema.array().parse([
		...[
			"pass",
			"fail",
			"silent",
			"world",
			"night",
			"exact",
		].map((ruleSetUid) => ({
			uid: ruleSetUid,
			title: ruleSetUid,
			ruleSets: [
				{
					ruleSetUid,
				},
			],
		})),
		{
			uid: "or-success",
			title: "OR success",
			ruleSets: [
				{
					ruleSetUid: "pass",
					not: true,
				},
				{
					ruleSetUid: "fail",
					not: true,
				},
				{
					ruleSetUid: "silent",
				},
			],
		},
		{
			uid: "or-failure",
			title: "OR failure",
			ruleSets: [
				{
					ruleSetUid: "pass",
					not: true,
				},
				{
					ruleSetUid: "fail",
				},
			],
		},
		{
			uid: "no-fallback",
			title: "No fallback",
			ruleSets: [
				{
					ruleSetUid: "silent",
				},
				{
					ruleSetUid: "pass",
				},
			],
		},
		{
			uid: "preflight",
			title: "Preflight",
			ruleSets: [
				{
					ruleSetUid: "silent",
				},
				{
					ruleSetUid: "world",
				},
			],
		},
	]),
};

export const logicConfig = prepareGameConfigFn(config);

export const evaluateFx = (
	props: evaluateConditionFx.Props,
	prepared: GameConfig,
	read: Effect.Effect<RuntimeSchema.Type> = Effect.succeed(snapshot),
) =>
	evaluateConditionFx(props).pipe(
		Effect.provideService(GameConfigFx, prepared),
		Effect.provideService(RuntimeFx, {
			read,
		}),
	);
