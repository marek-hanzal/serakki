import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { constantLineConditions } from "~test/condition/support/constantConditions";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";
import { guaranteedMergeOutput } from "~test/item-merge/support/createMergeTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { LineSchema } from "~/production-line/schema/LineSchema";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import {
	boardFn,
	configFn,
	originalStateFn,
	mergeFx,
	activeFx,
} from "./ItemStack.lifecycle.test/fixture";

const materialFn = (itemUid: string, mode: "consume" | "reserve") => ({
	type: "materials" as const,
	mode,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid,
		},
	},
	quantity: {
		min: 1,
		max: 1,
	},
});

it.each([
	"roomy",
	"full",
] as const)(
	"Restore on a %s Board preserves predecessor work and atomically returns outgoing materials",
	(capacity) => {
		const config = configFn();
		if (capacity === "full") {
			config.spaces[0].width = 2;
			config.spaces[0].height = 1;
		}
		config.items.result.lines = [
			LineSchema.parse({
				...constantLineConditions,
				uid: "work:result",
				title: "Work",
				input: [
					materialFn("output:a", "consume"),
					materialFn("output:b", "reserve"),
				],
				outcome: guaranteedMergeOutput({
					itemUid: "output:b",
				}),
			}),
			LineSchema.parse({
				...constantLineConditions,
				uid: "buffer:result",
				title: "Buffer",
				input: [
					materialFn("output", "consume"),
				],
			}),
		];
		config.items.result.production = {
			maxQueueSize: config.items.result.production?.maxQueueSize ?? 1,
			lines: [
				{
					uid: "work:result",
					lineUid: "work:result",
					runtimeMs: 1_000,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
				{
					uid: "buffer:result",
					lineUid: "buffer:result",
					runtimeMs: 1_000,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		};
		const state = originalStateFn();
		state.jobs = [
			{
				id: "job:original",
				ownerItemId: "original",
				lineUid: "work:target",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work:target",
				}),
				durationMs: 1_000,
				remainingMs: 500,
			},
		];
		const originalRoom = readSpaceInstanceIdFn({
			ownerItemId: "original",
			spaceUid: "room-7",
		});
		state.items[1].inventories = {
			"room-7": originalRoom,
		};
		state.spaceUidByInstance[originalRoom] = "room-7";
		state.items.push({
			id: "original-room-content",
			itemUid: "output",
			location: {
				...boardFn(0),
				space: originalRoom,
			},
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* mergeFx("food", "original");
				const top = yield* activeFx("result");
				for (const [id, itemUid, lineUid, inputIndex] of [
					[
						"consumed",
						"output:a",
						"work:result",
						0,
					],
					[
						"reserved",
						"output:b",
						"work:result",
						1,
					],
					[
						"unused",
						"output",
						"buffer:result",
						0,
					],
				] as const) {
					const source = yield* spawnItemFx({
						id,
						itemUid,
						location: boardFn(0),
					});
					yield* bufferInputMaterialForTestFx({
						ownerItemId: top.id,
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: lineUid,
						}),
						inputIndex,
						sourceItemId: source.id,
						sourceItemRevision: source.revision,
					});
				}
				const started = yield* startLineFx({
					ownerItemId: top.id,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "work:result",
					}),
				});
				const temporaryRoom = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const room = yield* resolveSpaceInstanceFx({
							ownerItemId: top.id,
							spaceUid: "room-7",
							runtime,
						});
						if (room === undefined) throw new Error("Missing temporary room.");
						return [
							room.space,
							room.runtime,
						] as const;
					}),
				);
				yield* spawnItemFx({
					id: "temporary-room-content",
					itemUid: "output",
					location: {
						...boardFn(0),
						space: temporaryRoom,
					},
				});
				yield* spawnItemFx({
					id: "antidote",
					itemUid: "blocker",
					location: boardFn(0),
				});
				const before = yield* (yield* CommittedTransitionsFx).read;
				const attempted = yield* mergeFx("antidote", top.id).pipe(Effect.result);
				return {
					top,
					started,
					temporaryRoom,
					attempted,
					before,
					transition: yield* (yield* CommittedTransitionsFx).read,
				};
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		if (capacity === "full") {
			expect(Result.isFailure(result.attempted)).toBe(true);
			if (Result.isFailure(result.attempted))
				expect(result.attempted.failure._tag).toBe("PlacementUnavailableError");
			expect(result.transition).toBe(result.before);
			return;
		}
		expect(Result.isSuccess(result.attempted)).toBe(true);
		const runtime = result.transition.runtime;
		expect(runtime.jobs).toEqual(state.jobs);
		expect(runtime.items.find(({ id }) => id === "original")?.location).toEqual(boardFn(1));
		expect(
			runtime.items.some(
				({ id }) =>
					id === result.top.id || id === "consumed" || id === "temporary-room-content",
			),
		).toBe(false);
		for (const id of [
			"reserved",
			"unused",
		])
			expect(runtime.items.find((item) => item.id === id)?.location.scope).toBe("board");
		expect(
			runtime.items.filter(({ item }) => item.uid === "output:b").map(({ id }) => id),
		).toEqual([
			"reserved",
		]);
		expect(runtime.spaceUidByInstance[originalRoom]).toBe("room-7");
		expect(runtime.spaceUidByInstance[result.temporaryRoom]).toBeUndefined();
		expect(runtime.items.some(({ id }) => id === "original-room-content")).toBe(true);
		expect(runtime.defaultProductionByOwnerItemId).toEqual({
			original: null,
		});
		expect(result.transition.events).toContainEqual(
			expect.objectContaining({
				type: "job:aborted",
				jobId: result.started.job.id,
			}),
		);
		expect(result.transition.events.some((event) => event.type === "job:completed")).toBe(
			false,
		);
	},
);

it.each([
	"remove",
	"replace",
	"reset",
] as const)(
	"%s destroys sleeping work and rooms without reviving it or touching a separate room",
	(operation) => {
		const config = configFn();
		config.items.output.lines = [
			LineSchema.parse({
				...constantLineConditions,
				uid: "buffer:top",
				title: "Buffer",
				input: [
					materialFn("output", "consume"),
				],
			}),
		];
		config.items.output.production = {
			maxQueueSize: config.items.output.production?.maxQueueSize ?? 1,
			lines: [
				{
					uid: "buffer:top",
					lineUid: "buffer:top",
					runtimeMs: 1_000,
					default: false,
					ui: "default",
					show: "condition:always",
					hide: "condition:never",
				},
			],
		};
		const state = originalStateFn();
		state.items = state.items.filter(({ id }) => id !== "food");
		state.items[0].location = {
			scope: "stack",
			ownerItemId: "top",
		};
		state.jobs = [
			{
				id: "job:original",
				ownerItemId: "original",
				lineUid: "work:target",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "work:target",
				}),
				durationMs: 1_000,
				remainingMs: 500,
			},
		];
		const originalRoom = readSpaceInstanceIdFn({
			ownerItemId: "original",
			spaceUid: "room-7",
		});
		const topRoom = readSpaceInstanceIdFn({
			ownerItemId: "top",
			spaceUid: "room-7",
		});
		state.items[0].inventories = {
			"room-7": originalRoom,
		};
		state.items.push(
			{
				id: "top",
				itemUid: "output",
				location: boardFn(1),
				inventories: {
					"room-7": topRoom,
				},
			},
			{
				id: "original-content",
				itemUid: "output",
				location: {
					...boardFn(0),
					space: originalRoom,
				},
			},
			{
				id: "top-content",
				itemUid: "output",
				location: {
					...boardFn(0),
					space: topRoom,
				},
			},
			{
				id: "independent",
				itemUid: "output",
				location: boardFn(0, "remote"),
			},
		);
		state.spaceUidByInstance = {
			...state.spaceUidByInstance,
			[originalRoom]: "room-7",
			[topRoom]: "room-7",
			[boardFn(0, "remote").space]: "remote",
		};
		const result = Effect.runSync(
			Effect.gen(function* () {
				if (operation === "remove") {
					const buffered = yield* spawnItemFx({
						id: "top-buffered",
						itemUid: "output",
						location: boardFn(0),
					});
					yield* bufferInputMaterialForTestFx({
						ownerItemId: "top",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "buffer:top",
						}),
						inputIndex: 0,
						sourceItemId: buffered.id,
						sourceItemRevision: buffered.revision,
					});
				}
				if (operation === "reset")
					yield* resetSpaceFx({
						spaceUid: "cleared",
					});
				else {
					yield* spawnItemFx({
						id: "eraser",
						itemUid: operation === "remove" ? "output:a" : "output:b",
						location: boardFn(0),
					});
					yield* mergeFx("eraser", "top");
				}
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config,
					state,
				}),
			),
		);
		expect(result.jobs).toEqual([]);
		expect(result.defaultProductionByOwnerItemId).toEqual({});
		expect(result.items.some(({ id }) => id === "original" || id === "original-content")).toBe(
			false,
		);
		expect(result.spaceUidByInstance[originalRoom]).toBeUndefined();
		expect(result.items.find(({ id }) => id === "independent")?.location).toEqual(
			boardFn(0, "remote"),
		);
		if (operation === "remove")
			expect(result.items.find(({ id }) => id === "top-buffered")?.location.scope).toBe(
				"board",
			);
		if (operation === "replace") {
			expect(result.items.find(({ id }) => id === "top")?.item.uid).toBe("target");
			expect(result.items.some(({ id }) => id === "top-content")).toBe(true);
			expect(result.spaceUidByInstance[topRoom]).toBe("room-7");
		} else {
			expect(result.items.some(({ id }) => id === "top" || id === "top-content")).toBe(false);
			expect(result.spaceUidByInstance[topRoom]).toBeUndefined();
		}
	},
);
