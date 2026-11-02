import { constantConditions } from "~test/condition/support/constantConditions";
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
						enable: "condition:first",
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
							show: "condition:always",
							hide: "condition:never",
						},
						{
							uid: "line:second",
							lineUid: "line:second",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				conditions: [
					...constantConditions.conditions,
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
										hintTrue: "Find water",
										hintFalse: "Find water",
									},
									{
										type: "range",
										min: 1,
										query: createQueryFn("second"),
										not: true,
										hintFalse: "Find water",
									},
									{
										type: "range",
										min: 1,
										query: createQueryFn("second"),
										not: false,
										hintFalse: "Find a tool",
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
										type: "constant",
										value: true,
										not: false,
										hintTrue: "Find water",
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
					...constantConditions.conditions,
					{
						uid: "condition:" + "ruleset:first",
						title: "Second local requirements",
						ruleSets: [
							{
								uid: "ruleset:first",
								title: "Second local requirements",
								rules: [
									{
										type: "constant",
										value: true,
										not: false,
										hintTrue: "Find water",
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
