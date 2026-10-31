import { runTickRuntimeByFx } from "~test/game-tick/support/runTickRuntimeByFx";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { mergeItemsFx } from "~/item-merge/fx/mergeItemsFx";
import { readRuntimeStackFn } from "~/game-runtime/fn/readRuntimeStackFn";
import { ApplicationDiagnostics } from "~/application-diagnostics/service/ApplicationDiagnostics";
import type { DiagnosticRecordSchema } from "~/application-diagnostics/schema/DiagnosticRecordSchema";
import {
	boardFn,
	configFn,
	originalStateFn,
	stateFn,
	mergeFx,
	activeFx,
} from "./ItemStack.lifecycle.test/fixture";

it("stacks fresh forms and restores exact predecessors LIFO at the transported top without reviving stale revisions", () => {
	const config = configFn();
	config.items.target.counters = [
		{
			uid: "charge",
			name: "charge",
			title: "Charge",
			min: 0,
			max: 10,
			initial: 9,
		},
	];
	config.items.result.counters = [
		{
			uid: "charge",
			name: "charge",
			title: "Charge",
			min: 0,
			max: 10,
			initial: 2,
		},
	];
	const state = originalStateFn();
	state.items = state.items.map((item) =>
		item.itemUid === "target"
			? {
					...item,
					counters: {
						charge: {
							min: 1,
							max: 7,
							value: 6,
						},
					},
				}
			: item,
	);
	const result = Effect.runSync(
		Effect.gen(function* () {
			const before = yield* activeFx("target");
			yield* mergeFx("food", before.id);
			const fed = yield* activeFx("result");
			const pushed = yield* readRuntimeFx();
			yield* runTickRuntimeByFx({
				elapsedMs: 100,
			});
			const sleeping = yield* readRuntimeFx();
			yield* spawnItemFx({
				id: "second-food",
				itemUid: "source",
				location: boardFn(0),
			});
			yield* mergeFx("second-food", fed.id);
			const statue = yield* activeFx("output");
			yield* spawnItemFx({
				id: "portal",
				itemUid: "portal",
				location: boardFn(3),
			});
			yield* mergeFx(statue.id, "portal");
			const moved = yield* activeFx("output");
			yield* spawnItemFx({
				id: "antidote:1",
				itemUid: "blocker",
				location: boardFn(0, "remote"),
			});
			yield* mergeFx("antidote:1", moved.id);
			const firstRestored = yield* activeFx("result");
			yield* spawnItemFx({
				id: "antidote:2",
				itemUid: "blocker",
				location: boardFn(0, "remote"),
			});
			yield* mergeFx("antidote:2", firstRestored.id);
			const original = yield* activeFx("target");
			const restored = yield* readRuntimeFx();
			const staleSource = yield* spawnItemFx({
				id: "stale-food",
				itemUid: "source",
				location: boardFn(0, "remote"),
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			const stale = yield* mergeItemsFx({
				sourceItemId: staleSource.id,
				sourceRevision: staleSource.revision,
				targetItemId: original.id,
				targetRevision: before.revision,
			}).pipe(Effect.result);
			return {
				before,
				fed,
				pushed,
				sleeping,
				statue,
				moved,
				firstRestored,
				original,
				restored,
				stale,
				transition,
				afterStale: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
	expect(result.fed.id).not.toBe(result.before.id);
	expect(result.fed.counters).toEqual({
		charge: {
			min: 0,
			max: 10,
			value: 2,
		},
	});
	expect(result.sleeping.items.find((item) => item.id === result.before.id)?.counters).toEqual(
		result.before.counters,
	);
	expect(result.fed.schedule).toMatchObject({
		remainingDurationMs: 20_000,
		remainingIntervalMs: 2_000,
	});
	expect(result.pushed.defaultProductionByOwnerItemId).toEqual({
		original: null,
	});
	expect(result.pushed.items.find(({ id }) => id === "original")).toMatchObject({
		mergeSequence: 5,
		schedule: result.before.schedule,
		location: {
			scope: "stack",
			ownerItemId: result.fed.id,
		},
	});
	expect(result.moved.location).toMatchObject({
		scope: "board",
		space: boardFn(0, "remote").space,
	});
	expect(result.firstRestored.id).toBe(result.fed.id);
	expect(result.firstRestored.location).toEqual(result.moved.location);
	expect(result.original.id).toBe(result.before.id);
	expect(result.original.location).toEqual(result.moved.location);
	expect(result.original.schedule).toEqual(result.before.schedule);
	expect(result.firstRestored.counters).toEqual(result.fed.counters);
	expect(result.original.counters).toEqual({
		charge: {
			min: 1,
			max: 7,
			value: 6,
		},
	});
	expect(result.original.revision).not.toBe(result.before.revision);
	expect(
		result.restored.items.some(({ id }) => id === result.fed.id || id === result.statue.id),
	).toBe(false);
	expect(Result.isFailure(result.stale)).toBe(true);
	expect(result.afterStale).toBe(result.transition);
});

it("admits the 64th form and atomically rejects repeated 65th pushes without consuming the source or flooding diagnostics", () => {
	const records: DiagnosticRecordSchema.Type[] = [];
	const state = stateFn([
		{
			id: "food",
			itemUid: "source",
			location: boardFn(0),
		},
		...Array.from(
			{
				length: 63,
			},
			(_, index) => ({
				id: `form:${index}`,
				itemUid: "output",
				location:
					index === 0
						? boardFn(1)
						: {
								scope: "stack" as const,
								ownerItemId: `form:${index - 1}`,
							},
			}),
		),
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* mergeFx("food", "form:0");
			const top = yield* activeFx("output");
			const before = yield* (yield* CommittedTransitionsFx).read;
			const first = yield* mergeFx("food", top.id).pipe(Effect.result);
			const second = yield* mergeFx("food", top.id).pipe(Effect.result);
			return {
				top,
				before,
				first,
				second,
				after: yield* (yield* CommittedTransitionsFx).read,
			};
		}).pipe(
			useGameFx({
				config: configFn("use"),
				state,
			}),
			Effect.provideService(ApplicationDiagnostics, {
				writeApplicationLogFx: () => Effect.void,
				writeDiagnosticRecordFx: (record) =>
					Effect.sync(() => {
						records.push(record);
					}),
			}),
		),
	);
	expect(
		readRuntimeStackFn({
			itemId: result.top.id,
			runtime: result.before.runtime,
		}),
	).toHaveLength(64);
	for (const attempted of [
		result.first,
		result.second,
	]) {
		expect(Result.isFailure(attempted)).toBe(true);
		if (Result.isFailure(attempted))
			expect(attempted.failure).toMatchObject({
				_tag: "ItemStackDepthExceededError",
				itemId: result.top.id,
				depth: 65,
				limit: 64,
			});
	}
	expect(result.after).toBe(result.before);
	expect(records.filter(({ event }) => event === "stack-depth-rejected")).toHaveLength(1);
});
