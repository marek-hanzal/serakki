import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import { GameSourceFileSchema } from "~/game-config-source/schema/GameSourceFileSchema";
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
	...constantConditions,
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
		...constantLineConditions,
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
		lines: lines ?? [
			createLine({
				input,
				outcome,
			}),
		],
		production:
			production ??
			(lines === undefined
				? {
						maxQueueSize: 1,
						lines: [
							{
								uid: "line:test",
								lineUid: "line:test",
								runtimeMs: 0,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					}
				: undefined),
	});

export const createOutput = (
	drops: ReadonlyArray<{
		itemUid: string;
		placement?: "drop" | "random";
	}>,
) =>
	OutcomeTableSchema.parse([
		{
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: drops.map(({ itemUid, placement = "drop" }) => ({
						subject: "item" as const,
						type: "item",
						itemUid,
						quantity: {
							min: 1,
							max: 1,
						},
						placement,
						...constantOutcomeConditions,
					})),
				},
			],
		},
	]);

export const createRootSource = ({
	path = "/game/game.json",
	items = {},
	materials = Object.keys(items).map((uid) =>
		createTestMaterial(`artwork:${uid}`, `artwork:${uid}`),
	),
	spaces = [
		{
			ruleSets: [],
			conditions: [],
			lines: [],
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
} = {}) =>
	GameSourceFileSchema.parse({
		path,
		value: {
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
		},
	});
