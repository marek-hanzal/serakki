import type { z } from "zod";
import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";

export const TranslationTestUids = {
	first: 61001,
	second: 61002,
	firstLine: 61101,
	secondLine: 61102,
	firstCondition: 61201,
	unusedCondition: 61202,
	secondCondition: 61203,
	firstRuleSet: 61301,
	unusedRuleSet: 61302,
	secondRuleSet: 61303,
	firstEnergy: 61401,
	secondEnergy: 61402,
	removed: 61998,
	deleted: 61999,
} as const;

const createQueryFn = (itemUid: IdSchema.Type): z.infer<typeof ConditionQuerySchema> => ({
	distance: "far",
	selector: {
		type: "item",
		itemUid,
	},
});

export const createConfigFn = () => {
	const source = createRootSource().value;
	return GameConfigSchema.parse({
		...source,
		counters: [],
		meta: {
			id: "pack",
			title: "Shared",
			introduction: "# Welcome\n\nExact **Markdown**.\n",
			defaultSpaceSize: {
				width: 3,
				height: 3,
			},
		},

		items: {
			[TranslationTestUids.first]: {
				...createSimpleItem({
					uid: TranslationTestUids.first,
					title: "first",
				}),
				title: "Shared",

				production: {
					lines: [
						{
							...createLine({
								uid: TranslationTestUids.firstLine,
							}),
							title: "Shared",
							uid: TranslationTestUids.firstLine,
							runWhile: TranslationTestUids.firstCondition,
							runtimeMs: 0,
							ui: "default",
						},
						{
							...createLine({
								uid: TranslationTestUids.secondLine,
							}),
							uid: TranslationTestUids.secondLine,
							runtimeMs: 0,
							ui: "default",
						},
					],
				},
				conditions: [
					...timeConditions({
						daytime: 61501,
						daytimeRuleSet: 61502,
						nighttime: 61503,
						nighttimeRuleSet: 61504,
					}).conditions,
					{
						uid: TranslationTestUids.firstCondition,
						title: "First requirement",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: TranslationTestUids.firstRuleSet,
							title: "First requirements",
							children: [
								{
									type: "range",
									min: 1,
									query: createQueryFn(TranslationTestUids.first),
									not: false,
									hint: "Find water",
								},
								{
									type: "range",
									min: 1,
									query: createQueryFn(TranslationTestUids.second),
									not: true,
									hint: "Find water",
								},
								{
									type: "range",
									min: 1,
									query: createQueryFn(TranslationTestUids.second),
									not: false,
									hint: "Find a tool",
								},
							],
							not: false,
						},
					},
					{
						uid: TranslationTestUids.unusedCondition,
						title: "Unused requirements",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: TranslationTestUids.unusedRuleSet,
							title: "Unused requirements",
							children: [
								{
									type: "time",
									min: 36_000_000,
									max: 54_000_000,
									not: false,
									hint: "Find water",
								},
							],
							not: false,
						},
					},
				],
			},
			[TranslationTestUids.second]: {
				...createSimpleItem({
					uid: TranslationTestUids.second,
					title: "second",
				}),
				title: "Shared",
				conditions: [
					...timeConditions({
						daytime: 61601,
						daytimeRuleSet: 61602,
						nighttime: 61603,
						nighttimeRuleSet: 61604,
					}).conditions,
					{
						uid: TranslationTestUids.secondCondition,
						title: "Second local requirements",
						root: {
							type: "group" as const,
							operator: "and" as const,
							uid: TranslationTestUids.secondRuleSet,
							title: "Second local requirements",
							children: [
								{
									type: "time",
									min: 36_000_000,
									max: 54_000_000,
									not: false,
									hint: "Find water",
								},
							],
							not: false,
						},
					},
				],
			},
		},
		groups: [],
	});
};
