import { timeConditions } from "~test/condition/support/timeConditions";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { InputSchema } from "~/production-input/schema/InputSchema";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";

export const createItemBase = (id: string) => ({
	ui: "detail",
	trigger: "open",
	...timeConditions,
	uid: id,
	progress: "default",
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
	outcome,
}: {
	uid?: string;
	input?: ReadonlyArray<InputSchema.Type>;
	outcome?: OutcomeTableSchema.Type;
}) =>
	LineSchema.parse({
		uid,
		title: uid,
		description: uid,
		input,
		outcome,
	});

export const createExpiryLine = (outcome: OutcomeTableSchema.Type, uid = "line:expiry") =>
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
	lifetime,
	interval,
}: {
	id: string;
	input?: ReadonlyArray<InputSchema.Type>;
	outcome?: OutcomeTableSchema.Type;
	lines?: ReadonlyArray<LineSchema.Type>;
	production?: ItemSchema.Type["production"];
	lifetime?: ItemSchema.Type["lifetime"];
	interval?: ItemSchema.Type["interval"];
}) =>
	ItemSchema.parse({
		...createSimpleItem(id),
		ui: "production",
		trigger: "open",
		lifetime,
		interval,
		production:
			lines === undefined
				? (production ?? {
						maxQueueSize: 1,
						lines: [
							{
								uid: "line:test",
								line: createLine({
									input,
									outcome,
								}),
								runtimeMs: 0,
								default: false,
								ui: "default",
							},
						],
					})
				: {
						maxQueueSize: production?.maxQueueSize ?? 1,
						lines: [
							...(production?.lines ?? []),
							...lines.map((line, index) => ({
								uid: `test:production:${index}`,
								line,
								runtimeMs: 0,
								default: false,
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
	OutcomeTableSchema.parse({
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
	path = "/game/project.json",
	items = {},
	materials = Object.keys(items).map((uid) =>
		createTestMaterial(`artwork:${uid}`, `artwork:${uid}`),
	),
	spaces = [
		{
			conditions: [],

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
	items?: Record<string, unknown>;
	materials?: MaterialSchema.Type[];
	start?: StartSchema.Type;
	spaces?: SpaceSchema.Type[];
} = {}) => ({
	path,
	value: GameConfigSchema.parse({
		materials,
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
		$schema: "schema.json",
		resources: {
			hero: "hero",
		},
		meta: {
			id: "game:test",
			title: "Test",
			board: {
				width: 3,
				height: 3,
			},
		},
		start,
		spaces,
		items,
	}),
});
