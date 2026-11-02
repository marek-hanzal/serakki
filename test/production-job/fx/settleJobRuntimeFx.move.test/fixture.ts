import { ProductionSchema } from "~/production/schema/ProductionSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { serializeGameConfigFn } from "~/game-config/fn/serializeGameConfigFn";
import { Effect } from "effect";
import { expect } from "vitest";
import { tableFn, spaceFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startFx } from "~/game-start/fx/startFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { ItemSchema } from "~/item-definition/schema/ItemSchema";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";

const itemFn = (uid: string, fields: Partial<ItemSchema.Type> = {}) =>
	ItemSchema.parse({
		ui: "simple-production",
		trigger: "open",
		...constantConditions,
		uid,
		progress: "default",
		title: uid,
		artwork: {
			scale: 1,
			materialUid: uid,
		},
		moves: [
			{
				uid: "wander",
				title: "Wander",
				weight: 1,
				...constantLineConditions,
			},
		],
		...fields,
	});
const lineFn = (uid: string, fields: Partial<LineSchema.Type> = {}) =>
	LineSchema.parse({
		...constantLineConditions,
		uid,
		title: uid,
		input: [],
		...fields,
	});

const productionFn = (uid: string, runtimeMs = 0) =>
	ProductionSchema.parse({
		uid,
		lineUid: uid,
		runtimeMs,
		show: "condition:always",
		hide: "condition:never",
	});

export const config = GameConfigSchema.parse({
	materials: [
		"bag",
		"walker",
		"portal",
		"tool",
		"inner",
		"kept",
		"forbidden",
	].map((uid) => createTestMaterial(uid, uid)),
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
		id: "reservation-move",
		title: "Reservation Move",
		board: {
			width: 3,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "initial",
		initialSpaceUids: [
			"initial",
		],
	},
	items: {
		bag: itemFn("bag", {
			production: {
				maxQueueSize: 1,
				lines: [
					productionFn("open"),
				],
			},
			lines: [
				lineFn("open", {
					outcome: tableFn([
						spaceFn({
							type: "inventory",
							spaceUid: "room",
						}),
					]),
				}),
			],
		}),
		walker: itemFn("walker", {
			lines: [
				lineFn("escape", {
					...constantLineConditions,
					input: [
						{
							type: "materials",
							mode: "reserve",
							quantity: {
								min: 1,
								max: 1,
							},
							query: {
								selector: {
									type: "item",
									itemUid: "tool",
								},
								distance: "far",
							},
						},
					],
					outcome: tableFn([
						{
							type: "move",
							...constantOutcomeConditions,
						},
					]),
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					productionFn("escape", 200),
				],
			},
		}),
		portal: itemFn("portal", {
			lines: [
				{
					uid: "interaction-line:69b7e306616b7af114d99da2:target",
					title: "target Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: tableFn([
						{
							type: "space-reset",
							targetSpaceUid: "initial",
							spaceUid: "cleared",
							...constantOutcomeConditions,
						},
					]),
				},
				{
					uid: "interaction-line:69b7e306616b7af114d99da2:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: [
						{
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									type: "guaranteed",
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
											destination: {
												type: "space",
												spaceUid: "room-7",
											},
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
							],
						},
					],
				},
			],
			interactions: [
				{
					uid: "interaction:69b7e306616b7af114d99da2",
					on: "receive" as const,
					selector: {
						type: "any",
					},
					first: "dragged",
					dragged: [
						{
							lineUid: "interaction-line:69b7e306616b7af114d99da2:dragged",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "interaction-line:69b7e306616b7af114d99da2:target",
							weight: 1,
						},
					],
				},
			],
		}),
		tool: itemFn("tool", {
			production: {
				maxQueueSize: 1,
				lines: [
					productionFn("open-tool"),
				],
			},
			lifetime: {
				durationMs: 100000,
				lines: [
					{
						lineUid: "expire-tool",
						weight: 1,
					},
				],
			},

			lines: [
				lineFn("open-tool", {
					outcome: tableFn([
						spaceFn({
							type: "inventory",
							spaceUid: "tool-room",
						}),
					]),
				}),
				lineFn("expire-tool", {
					outcome: tableFn([
						{
							subject: "item" as const,
							type: "item",
							itemUid: "forbidden",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					]),
				}),
			],
		}),
		inner: itemFn("inner", {
			production: {
				maxQueueSize: 1,
				lines: [
					productionFn("open-inner"),
				],
			},
			lines: [
				lineFn("open-inner", {
					outcome: tableFn([
						spaceFn({
							type: "inventory",
							spaceUid: "inner-room",
						}),
					]),
				}),
			],
		}),
		kept: itemFn("kept", {
			lines: [
				lineFn("long-work", {
					outcome: tableFn([
						{
							subject: "item" as const,
							type: "item",
							itemUid: "forbidden",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							...constantOutcomeConditions,
						},
					]),
				}),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					productionFn("long-work", 100000),
				],
			},
		}),
		forbidden: itemFn("forbidden"),
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "initial",
			title: "Initial",
			width: 3,
			height: 1,
			board: [
				{
					itemUid: "bag",
					x: 0,
					y: 0,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "cleared",
			title: "Cleared",
			width: 3,
			height: 1,
			board: [],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "room",
			title: "Room",
			width: 3,
			height: 1,
			board: [
				{
					itemUid: "walker",
					x: 0,
					y: 0,
				},
				{
					itemUid: "portal",
					x: 1,
					y: 0,
				},
				{
					itemUid: "tool",
					x: 2,
					y: 0,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "tool-room",
			title: "Tool room",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: "inner",
					x: 0,
					y: 0,
				},
			],
		},
		{
			atmosphereUid: "atmosphere:default",
			uid: "inner-room",
			title: "Inner room",
			width: 2,
			height: 1,
			board: [
				{
					itemUid: "kept",
					x: 0,
					y: 0,
				},
			],
		},
		{
			uid: "room-7",
			title: "room-7",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});
export const readFx = Effect.gen(function* () {
	const transition = yield* (yield* CommittedTransitionsFx).read;
	yield* assertRuntimeFx({
		runtime: transition.runtime,
	});
	return transition;
});
export const savedStateFx = Effect.gen(function* () {
	const { runtime } = yield* readFx;
	const state = StateSchema.parse(
		JSON.parse(
			JSON.stringify(
				fromRuntimeFn({
					runtime,
				}),
			),
		),
	);
	const hydrated = yield* fromStateFx({
		state,
	});
	expect(
		fromRuntimeFn({
			runtime: hydrated,
		}),
	).toEqual(state);
	return state;
});
/** Prepares one real reserved Job with one work step left before completion. */
export const prepareFx = Effect.gen(function* () {
	const diagnostics = yield* validateGameConfigFx({
		config: serializeGameConfigFn(yield* GameConfigFx),
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((entry) => entry.severity === "error")).toEqual([]);
	yield* startFx();
	const bag = (yield* readFx).runtime.items.find((item) => item.item.uid === "bag")!;
	yield* enqueueLineFx({
		ownerItemId: bag.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "open",
		}),
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const opened = (yield* readFx).runtime;
	const room = opened.items.find((item) => item.id === bag.id)!.inventories!.room;
	const walker = opened.items.find((item) => item.item.uid === "walker")!;
	const tool = opened.items.find((item) => item.item.uid === "tool")!;
	yield* enqueueLineFx({
		ownerItemId: tool.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "open-tool",
		}),
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const inner = (yield* readFx).runtime.items.find((item) => item.item.uid === "inner")!;
	yield* enqueueLineFx({
		ownerItemId: inner.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "open-inner",
		}),
	});
	yield* advanceRuntimeElapsedFx({
		elapsedMs: 100,
	});
	const kept = (yield* readFx).runtime.items.find((item) => item.item.uid === "kept")!;
	yield* enqueueLineFx({
		ownerItemId: kept.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "long-work",
		}),
	});
	yield* enqueueLineFx({
		ownerItemId: walker.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "escape",
		}),
	});
	for (let attempt = 0; attempt < 40; attempt++) {
		const { runtime } = yield* readFx;
		if (runtime.jobs.some((job) => job.ownerItemId === walker.id)) {
			// End-step admission earns its first work quantum at the following boundary.
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect(
				(yield* readFx).runtime.jobs.find((job) => job.ownerItemId === walker.id)
					?.remainingMs,
			).toBe(100);
			return {
				room,
				walkerId: walker.id,
				toolId: tool.id,
				bagId: bag.id,
				innerId: inner.id,
				keptId: kept.id,
				state: yield* savedStateFx,
			};
		}
		yield* advanceRuntimeElapsedFx({
			elapsedMs: 100,
		});
	}
	throw new Error("Escape job did not start");
});
