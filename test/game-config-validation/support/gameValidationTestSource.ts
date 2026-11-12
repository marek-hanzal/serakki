import { timeConditions } from "~test/condition/support/timeConditions";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const createItemBase = (id: string) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions,
	uid: id,
	title: id,
	description: id,
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

export const createSimpleItem = (id: string) =>
	ItemSchema.parse({
		...createItemBase(id),
		ui: "detail",
		trigger: "open",
	});

export const createLine = ({
	uid = "line:test",
	input = [],
	outcome = {
		type: "sequence",
		outcome: [],
	},
}: {
	uid?: string;
	input?: ReadonlyArray<InputSchema.Type>;
	outcome?: OutcomePlanSchema.Type;
}) =>
	ProductionLineSchema.parse({
		runtimeMs: 0,
		uid,
		title: uid,
		description: uid,
		input,
		outcome,
	});

export const createExpiryLine = (outcome: OutcomePlanSchema.Type, uid = "line:expiry") =>
	createLine({
		uid,
		input: [],
		outcome,
	});

export const createProducerItem = ({
	id,
	input,
	outcome,
	lines,
	production,
	interval,
}: {
	id: string;
	input?: ReadonlyArray<InputSchema.Type>;
	outcome?: OutcomePlanSchema.Type;
	lines?: ReadonlyArray<ProductionLineSchema.Type>;
	production?: ItemSchema.Type["production"];
	interval?: ItemSchema.Type["interval"];
}) =>
	ItemSchema.parse({
		...createSimpleItem(id),
		ui: "production",
		trigger: "open",
		interval,
		production:
			lines === undefined
				? (production ?? {
						lines: [
							{
								...createLine({
									input,
									outcome,
								}),
								uid: "line:test",
								runtimeMs: 0,
								ui: "default",
							},
						],
					})
				: {
						lines: [
							...(production?.lines ?? []),
							...lines.map((line) => ({
								...line,
								runtimeMs: 0,
								ui: "default",
							})),
						],
					},
	});

export const createOutput = (
	drops: ReadonlyArray<{
		itemUid: string;
		placement?: "drop" | "random";
	}>,
) =>
	OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				roll: [
					{
						chance: 1,
						outcome: drops.map(({ itemUid, placement = "drop" }) => ({
							subject: "item" as const,
							type: "item",
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement,
						})),
					},
				],
			},
		],
	});

export const createRootSource = ({
	groups = [],
	counters = [],
	path = "/game/project.json",
	items = {},
	materials = Object.keys(items).map((uid) =>
		createTestMaterial(`artwork:${uid}`, `artwork:${uid}`),
	),
	spaces = [
		{
			atmosphereUid: "atmosphere:default",
			mask: [],
			uid: "initial",
			title: "Initial",
			width: 3,
			height: 3,
			board: [],
		},
	],
	start = {
		time: 720,
		currentSpaceUid: "initial",
		initialSpaceUids: [
			"initial",
		],
	},
}: {
	path?: string;
	groups?: GameConfigSchema.Type["groups"];
	counters?: GameConfigSchema.Type["counters"];
	items?: Record<string, unknown>;
	materials?: MaterialSchema.Type[];
	start?: StartSchema.Type;
	spaces?: SpaceSchema.Type[];
} = {}) => ({
	path,
	value: GameConfigSchema.parse({
		groups,
		counters,
		materials,
		atmospheres: [
			{
				lighting: {
					shadowCapacity: 1,
					phases: [],
				},
				uid: "atmosphere:default",
				title: "Default",
			},
		],
		cursors: {},
		$schema: "schema.json",
		resources: {
			hero: "hero",
		},
		meta: {
			id: "game:test",
			title: "Test",
			defaultSpaceSize: {
				width: 3,
				height: 3,
			},
		},
		start,
		spaces,
		items,
	}),
});
