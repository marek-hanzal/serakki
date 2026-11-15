import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import type { z } from "zod";

import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { QuantitySchema } from "~/item-definition/schema/QuantitySchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export const BlueprintTestUids = {
	blueprint: 11,
	target: 12,
	byproduct: 13,
	tool: 14,
	blocker: 15,
	home: 21,
	atmosphere: 31,
	hero: 41,
	line: 101,
} as const;
const U = BlueprintTestUids;
const timeConditionsFn = (uid: number) =>
	timeConditions({
		daytime: 1000 + uid * 10,
		daytimeRuleSet: 1001 + uid * 10,
		nighttime: 1002 + uid * 10,
		nighttimeRuleSet: 1003 + uid * 10,
	});

const simpleItem = ({ id, title }: { id: number; title: string }) =>
	ItemSchema.parse({
		...timeConditionsFn(id),
		uid: id,
		title,
		description: title,
		ui: "detail",
		trigger: "open",
		artwork: {
			scale: 0.8,
			materialUid: id + 40,
		},
	});

const blueprintItem = ({
	id,
	title,
	lineUid,
	outcome = {
		type: "sequence",
		outcome: [],
	},
}: {
	id: number;
	title: string;
	lineUid: number;
	outcome?: z.input<typeof OutcomePlanSchema>;
}) =>
	ItemSchema.parse({
		...timeConditionsFn(id),
		uid: id,
		title,
		description: title,
		ui: "production",
		trigger: "open",
		artwork: {
			scale: 0.8,
			materialUid: id + 40,
		},

		production: {
			lines: [
				{
					uid: lineUid,
					title: "line:blueprint:outcome",
					description: "line:blueprint:outcome",
					input: [],
					outcome,
					runtimeMs: 200,
					ui: "default",
				},
			],
		},
	});

const guaranteedOutput = (
	drops: ReadonlyArray<{
		itemId: number;
		quantity: z.input<typeof QuantitySchema>;
		placement?: "drop";
	}>,
) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1 as const,
						outcome: drops.map(({ itemId, quantity, placement = "drop" }) => ({
							type: "item" as const,
							subject: "item" as const,
							itemUid: itemId,
							quantity,
							placement,
						})),
					},
				],
			},
		],
	});

const blueprintOutput = (
	primaryItemId: number,
	byproducts: ReadonlyArray<{
		itemId: number;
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
	groups: [],
	counters: [],
	materials: [
		{
			uid: U.blueprint,
			title: "blueprint:outcome",
		},
		{
			uid: U.target,
			title: "item:target-unlimited",
		},
		{
			uid: U.byproduct,
			title: "item:byproduct",
		},
		{
			uid: U.tool,
			title: "item:tool",
		},
		{
			uid: U.blocker,
			title: "item:blocker",
		},
	].map(({ uid, title }) => createTestMaterial(uid + 40, uid + 50, `artwork:${title}`)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
	},
	meta: {
		id: "game:blueprint-completion",
		title: "Blueprint completion",
		defaultSpaceSize: {
			width: 3,
			height: 2,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: U.home,
		initialSpaceUids: [
			U.home,
		],
	},
	items: {
		[U.blueprint]: blueprintItem({
			id: U.blueprint,
			title: "blueprint:outcome",
			lineUid: U.line,
			outcome: blueprintOutput(U.target, [
				{
					itemId: U.byproduct,
					quantity: {
						min: 1,
						max: 1,
					},
				},
			]),
		}),
		[U.target]: simpleItem({
			id: U.target,
			title: "item:target-unlimited",
		}),
		[U.byproduct]: simpleItem({
			id: U.byproduct,
			title: "item:byproduct",
		}),
		[U.tool]: simpleItem({
			id: U.tool,
			title: "item:tool",
		}),
		[U.blocker]: simpleItem({
			id: U.blocker,
			title: "item:blocker",
		}),
	},
	spaces: [
		{
			uid: U.home,
			title: "home",
			width: 3,
			height: 2,
			atmosphereUid: U.atmosphere,
			board: [],
		},
	],
} satisfies z.input<typeof GameConfigSchema>);
