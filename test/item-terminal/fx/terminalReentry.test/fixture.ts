import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import type { TerminalModeSchema } from "~/item-terminal/schema/TerminalModeSchema";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";

const itemFn = (uid: string, fields: Partial<ItemSchema.Type> = {}) =>
	ItemSchema.parse({
		uid,
		progress: "default",
		title: uid,
		artwork: {
			scale: 0.8,
			materialUid: `art:${uid}`,
		},
		...fields,
	});
const outputFn = (itemUid: string) =>
	OutcomeTableSchema.parse([
		{
			weight: 1,
			...constantOutcomeConditions,
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid,
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	]);
const lineFn = (uid: string, fields: Partial<LineSchema.Type> = {}) =>
	LineSchema.parse({
		...constantLineConditions,
		uid,
		title: uid,
		input: [],
		...fields,
	});

export const createConfigFn = ({
	mode = "loose-kill",
	selfSpend = true,
	depletionLine = false,
}: {
	readonly mode?: TerminalModeSchema.Type;
	readonly selfSpend?: boolean;
	readonly depletionLine?: boolean;
} = {}) =>
	GameConfigSchema.parse({
		...constantConditions,
		materials: [
			"owner",
			"tool",
			"expiry-output",
			"depleted-output",
			"work-output",
		].map((uid) => createTestMaterial(`art:${uid}`, `art:${uid}`)),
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
			id: "terminal-reentry",
			title: "Terminal reentry",
			board: {
				width: 4,
				height: 1,
			},
		},
		spaces: [
			{
				atmosphereUid: "atmosphere:default",
				uid: "initial",
				title: "Initial",
				width: 4,
				height: 1,
				board: [],
			},
			{
				uid: "home",
				title: "home",
				width: 4,
				height: 1,
				atmosphereUid: "atmosphere:default",
				board: [],
			},
		],
		start: {
			time: 720,
			currentSpaceUid: "initial",
			initialSpaceUids: [
				"initial",
			],
		},
		items: {
			owner: itemFn("owner", {
				units: {
					amount: 1,
					lines: depletionLine
						? [
								"on-depleted",
							]
						: [],
				},
				lifetime: {
					durationMs: 100,
					lines: [
						"on-expired",
					],
				},
				terminationMode: mode,
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "old-work",
							lineUid: "old-work",
							runtimeMs: 400,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
				lines: [
					lineFn("old-work", {
						outcome: outputFn("work-output"),
					}),
					lineFn("on-expired", {
						...constantLineConditions,
						input: selfSpend
							? [
									{
										type: "units",
										query: {
											selector: {
												type: "item",
												itemUid: "owner",
											},
											distance: "self",
										},
										units: {
											from: "self",
											cost: 1,
										},
									},
								]
							: [],
						outcome: outputFn("expiry-output"),
					}),
					...(depletionLine
						? [
								lineFn("on-depleted", {
									outcome: outputFn("depleted-output"),
								}),
							]
						: []),
				],
			}),
			tool: itemFn("tool", {
				merge: [
					{
						action: "use",
						effect: "spend",
						target: {
							type: "item",
							itemUid: "owner",
						},
					},
				],
			}),
			"expiry-output": itemFn("expiry-output"),
			"depleted-output": itemFn("depleted-output"),
			"work-output": itemFn("work-output"),
		},
	});

export const readCheckedFx = Effect.gen(function* () {
	const transition = yield* (yield* CommittedTransitionsFx).read;
	yield* assertRuntimeFx({
		runtime: transition.runtime,
	});
	const state = StateSchema.parse(
		JSON.parse(
			JSON.stringify(
				fromRuntimeFn({
					runtime: transition.runtime,
				}),
			),
		),
	);
	const restored = yield* fromStateFx({
		state,
	});
	expect(
		fromRuntimeFn({
			runtime: restored,
		}),
	).toEqual(state);
	return transition;
});

export const setupFx = Effect.gen(function* () {
	const config = yield* GameConfigFx;
	const diagnostics = yield* validateGameConfigFx({
		config: serializeGameConfigFn(config),
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((entry) => entry.severity === "error")).toEqual([]);
	yield* spawnItemFx({
		id: "owner",
		itemUid: "owner",
		location: {
			scope: "board",
			space: readSpaceInstanceIdFn({
				spaceUid: "initial",
			}),
			position: {
				x: 0,
				y: 0,
			},
		},
	});
	return yield* readCheckedFx;
});
