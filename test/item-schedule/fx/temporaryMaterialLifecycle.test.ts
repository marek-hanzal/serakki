import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { queryFx } from "~/item-query/fx/queryFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createTemporaryMaterialLifecycleTestConfig } from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const start = {
	ownerItemId: "runtime:owner",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "line:owner",
	}),
};
const advanceStepsFx = Effect.fn("advanceTemporaryMaterialTestStepsFx")(function* (
	count: number,
	runtime: RuntimeSchema.Type,
) {
	let draft = runtime;
	const facts: EngineFact[] = [];
	for (let index = 0; index < count; index++) {
		const step = yield* advanceRuntimeStepFx(draft);
		draft = step.runtime;
		facts.push(...step.facts);
	}
	return {
		runtime: draft,
		events: projectCommittedEngineFactsFn({
			previousRuntime: runtime,
			runtime: draft,
			facts,
		}),
	};
});

it("retires near-expiry Board material at start and finishes hydrated paid work without lifetime outcomes", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: start.ownerItemId,
				itemUid: "owner",
				location: board(0),
			});
			const material = yield* spawnItemFx({
				id: "runtime:temporary",
				itemUid: "temporary",
				location: board(1),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 500,
			});
			expect(
				(yield* readRuntimeFx()).items.find(({ id }) => id === material.id)?.schedule?.phase
					.remainingMs,
			).toBe(100);
			yield* startLineFx(start);
			const started = yield* readRuntimeFx();
			expect(started.items.find(({ id }) => id === material.id)).toBeUndefined();
			expect(
				yield* queryFx({
					origin: board(0),
					query: {
						selector: {
							type: "item",
							itemUid: "temporary",
						},
						distance: "spaces",
					},
				}),
			).toEqual([]);
			const saved = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: started,
						}),
					),
				),
			);
			expect(saved.items.find(({ id }) => id === material.id)).toBeUndefined();
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			expect(hydrated.jobs).toEqual(started.jobs);
			const completed = yield* advanceStepsFx(4, hydrated);
			expect(completed.runtime.jobs).toEqual([]);
			expect(completed.runtime.items.some(({ item }) => item.uid === "product")).toBe(true);
			expect(
				completed.runtime.items.some(
					({ item }) => item.uid === "residue" || item.uid === "temporary",
				),
			).toBe(false);
			expect(completed.events.filter(({ type }) => type === "job:completed")).toHaveLength(1);
			expect(completed.events.some(({ type }) => type === "job:aborted")).toBe(false);
		}).pipe(
			useGameFx({
				config: createTemporaryMaterialLifecycleTestConfig(400),
			}),
		),
	);
});

it("rolls back a blocked interval while Production keeps earning time", () => {
	const config = createTemporaryMaterialLifecycleTestConfig();
	config.items.owner.production!.lines[0].input = [];
	config.items.temporary.interval = [
		...(config.items.temporary.interval ?? []).filter((timer) => timer.uid !== "phase"),
		{
			uid: "phase",
			type: "sequence",
			intervalMs: 600,
			outcome: [
				{
					type: "remove",
				},
				{
					type: "item",
					subject: "item",
					itemUid: "residue",
					placement: "drop",
					quantity: {
						min: 2,
						max: 2,
					},
				},
			],
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: start.ownerItemId,
				itemUid: "owner",
				location: board(0),
			});
			yield* spawnItemFx({
				id: "runtime:temporary",
				itemUid: "temporary",
				location: board(1),
			});
			yield* spawnItemFx({
				id: "blocker",
				itemUid: "blocker",
				location: board(2),
			});
			yield* startLineFx(start);
			const blocked = yield* advanceStepsFx(6, yield* readRuntimeFx());
			const later = yield* advanceStepsFx(2, blocked.runtime);
			expect(blocked.runtime.jobs).toMatchObject([
				{
					remainingMs: 400,
				},
			]);
			expect(later.runtime.jobs).toMatchObject([
				{
					remainingMs: 200,
				},
			]);
			expect(
				later.runtime.items.find(({ id }) => id === "runtime:temporary")?.schedule,
			).toEqual({
				phase: {
					remainingMs: 400,
					pulseSequence: 1,
				},
			});
			expect(later.runtime.items.some(({ item }) => item.uid === "residue")).toBe(false);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
