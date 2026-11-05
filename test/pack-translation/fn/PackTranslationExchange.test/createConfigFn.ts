import { timeConditions } from "~test/condition/support/timeConditions";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { ConditionQuerySchema } from "~/item-query/schema/ConditionQuerySchema";
import {
	createRootSource,
	createSimpleItem,
	createLine,
} from "~test/game-config-validation/support/gameValidationTestSource";

const createQueryFn = (itemUid: string): ConditionQuerySchema.Type => ({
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
		meta: {
			id: "pack",
			title: "Shared",
			introduction: "# Welcome\n\nExact **Markdown**.\n",
			board: {
				width: 3,
				height: 3,
			},
		},

		items: {
			first: {
				...createSimpleItem("first"),
				title: "Shared",
				lines: [
					{
						...createLine({
							uid: "line:first",
						}),
						title: "Shared",
						available: "condition:first",
					},
					createLine({
						uid: "line:second",
					}),
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "line:first",
							lineUid: "line:first",
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
						{
							uid: "line:second",
							lineUid: "line:second",
							runtimeMs: 0,
							default: false,
							ui: "default",
						},
					],
				},
				conditions: [
					...timeConditions.conditions,
					{
						uid: "condition:first",
						title: "First requirement",
						ruleSets: [
							{
								uid: "ruleset:first",
								title: "First requirements",
								rules: [
									{
										type: "range",
										min: 1,
										query: createQueryFn("first"),
										not: false,
										hint: "Find water",
									},
									{
										type: "range",
										min: 1,
										query: createQueryFn("second"),
										not: true,
										hint: "Find water",
									},
									{
										type: "range",
										min: 1,
										query: createQueryFn("second"),
										not: false,
										hint: "Find a tool",
									},
								],
								not: false,
							},
						],
					},
					{
						uid: "condition:" + "ruleset:second",
						title: "Unused requirements",
						ruleSets: [
							{
								uid: "ruleset:second",
								title: "Unused requirements",
								rules: [
									{
										type: "time",
										min: 600,
										max: 900,
										not: false,
										hint: "Find water",
									},
								],
								not: false,
							},
						],
					},
				],
			},
			second: {
				...createSimpleItem("second"),
				title: "Shared",
				conditions: [
					...timeConditions.conditions,
					{
						uid: "condition:" + "ruleset:first",
						title: "Second local requirements",
						ruleSets: [
							{
								uid: "ruleset:first",
								title: "Second local requirements",
								rules: [
									{
										type: "time",
										min: 600,
										max: 900,
										not: false,
										hint: "Find water",
									},
								],
								not: false,
							},
						],
					},
				],
			},
		},
	});
};
