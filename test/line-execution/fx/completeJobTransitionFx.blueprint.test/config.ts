import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

const simpleItem = ({ id }: { id: string }) =>
	ItemSchema.parse({
		uid: id,
		title: id,
		description: id,
		ui: "simple",
		progress: "default",
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		lines: [],
	});

const blueprintItem = ({
	id,
	lineUid,
	outcome,
	reserveTool = false,
}: {
	id: string;
	lineUid: string;
	outcome?: z.input<typeof OutcomeTableSchema>;
	reserveTool?: boolean;
}) =>
	ItemSchema.parse({
		uid: id,
		title: id,
		description: id,
		ui: "default",
		progress: "default",
		artwork: {
			scale: 0.8,
			materialUid: `artwork:${id}`,
		},
		lines: [
			{
				...constantLineConditions,
				uid: lineUid,
				title: lineUid,
				description: lineUid,
				input: reserveTool
					? [
							{
								type: "materials" as const,
								units: {
									from: "self" as const,
									cost: 1,
								},
								query: {
									distance: "far" as const,
									selector: {
										type: "item" as const,
										itemUid: "item:tool",
									},
								},
								mode: "reserve" as const,
								quantity: {
									min: 1,
									max: 1,
								},
							},
						]
					: [
							{
								type: "units" as const,
								query: {
									distance: "self" as const,
									selector: {
										type: "item" as const,
										itemUid: id,
									},
								},
								units: {
									from: "self" as const,
									cost: 1,
								},
							},
						],
				outcome,
			},
		],
		production: {
			maxQueueSize: 1,
			lines: [
				{
					uid: lineUid,
					lineUid: lineUid,
					runtimeMs: 200,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		},
		units: {
			amount: 1,
			lines: [],
		},
	});

const guaranteedOutput = (
	drops: ReadonlyArray<{
		itemId: string;
		quantity: z.input<typeof QuantitySchema>;
		placement?: "drop";
	}>,
) =>
	OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed" as const,
					outcome: drops.map(({ itemId, quantity, placement = "drop" }) => ({
						type: "item" as const,
						itemUid: itemId,
						quantity,
						placement,
						...constantOutcomeConditions,
					})),
				},
			],
		},
	]);

const blueprintOutput = (
	primaryItemId: string,
	byproducts: ReadonlyArray<{
		itemId: string;
		quantity: z.input<typeof QuantitySchema>;
	}> = [],
) =>
	guaranteedOutput([
		{
			itemId: primaryItemId,
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
		},
		...byproducts,
	]);

export const blueprintConfig = GameConfigSchema.parse({
	...constantConditions,
	materials: [
		"blueprint:outcome",
		"blueprint:reserve",
		"item:target-unlimited",
		"item:byproduct",
		"item:tool",
		"item:blocker",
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
		id: "game:blueprint-completion",
		title: "Blueprint completion",
		board: {
			width: 3,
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
		"blueprint:outcome": blueprintItem({
			id: "blueprint:outcome",
			lineUid: "line:blueprint:outcome",
			outcome: blueprintOutput("item:target-unlimited", [
				{
					itemId: "item:byproduct",
					quantity: {
						min: 1,
						max: 1,
					},
				},
			]),
		}),
		"blueprint:reserve": blueprintItem({
			id: "blueprint:reserve",
			lineUid: "line:blueprint:reserve",
			outcome: blueprintOutput("item:target-unlimited", [
				{
					itemId: "item:byproduct",
					quantity: {
						min: 1,
						max: 1,
					},
				},
			]),
			reserveTool: true,
		}),
		"item:target-unlimited": simpleItem({
			id: "item:target-unlimited",
		}),
		"item:byproduct": simpleItem({
			id: "item:byproduct",
		}),
		"item:tool": simpleItem({
			id: "item:tool",
		}),
		"item:blocker": simpleItem({
			id: "item:blocker",
		}),
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
} satisfies z.input<typeof GameConfigSchema>);
