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
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { queryFx } from "~/item-query/fx/queryFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	TemporaryMaterialTestUids as U,
	createTemporaryMaterialLifecycleTestConfig,
} from "./temporaryMaterialLifecycle.test/createTemporaryMaterialLifecycleTestConfig";

const board = (x: number, space: number) => ({
	space,
	position: {
		x,
		y: 0,
	},
});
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
			const owner = yield* spawnItemFx({
				itemUid: U.owner,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const material = yield* spawnItemFx({
				itemUid: U.temporary,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 500,
			});
			expect(
				(yield* readRuntimeFx()).items.find(({ id }) => id === material.id)?.schedule?.[
					U.phase
				].remainingMs,
			).toBe(100);
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.line,
			});
			const started = yield* readRuntimeFx();
			expect(started.items.find(({ id }) => id === material.id)).toBeUndefined();
			expect(
				yield* queryFx({
					origin: board(0, owner.location.space),
					query: {
						selector: {
							type: "item",
							itemUid: U.temporary,
						},
						distance: "spaces",
					},
				}),
			).toEqual([]);
			const store = yield* RuntimeStoreFx;
			const checkpoint = CheckpointSchema.parse(
				JSON.parse(JSON.stringify(yield* store.readCheckpoint)),
			);
			const saved = checkpoint.state;
			expect(saved.items.find(({ id }) => id === material.id)).toBeUndefined();
			const hydrated = yield* fromStateFx({
				state: saved,
			});
			expect(hydrated.jobs).toEqual(started.jobs);
			expect({
				...checkpoint,
				state: fromRuntimeFn({
					runtime: hydrated,
				}),
			}).toEqual(checkpoint);
			expect(yield* store.readCheckpoint).toEqual(checkpoint);
			const completed = yield* advanceStepsFx(4, hydrated);
			expect(completed.runtime.jobs).toEqual([]);
			expect(completed.runtime.items.some(({ item }) => item.uid === U.product)).toBe(true);
			expect(
				completed.runtime.items.some(
					({ item }) => item.uid === U.residue || item.uid === U.temporary,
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
	config.items[U.owner].production!.lines[0].input = [];
	config.items[U.temporary].interval = [
		...(config.items[U.temporary].interval ?? []).filter((timer) => timer.uid !== U.phase),
		{
			uid: U.phase,
			type: "sequence",
			intervalMs: 600,
			outcome: [
				{
					type: "remove",
				},
				{
					type: "item",
					subject: "item",
					itemUid: U.residue,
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
			const owner = yield* spawnItemFx({
				itemUid: U.owner,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const material = yield* spawnItemFx({
				itemUid: U.temporary,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* spawnItemFx({
				itemUid: U.blocker,
				spaceUid: U.home,
				position: {
					x: 2,
					y: 0,
				},
			});
			yield* startLineFx({
				ownerItemId: owner.id,
				productionUid: U.line,
			});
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
			expect(later.runtime.items.find(({ id }) => id === material.id)?.schedule).toEqual({
				[U.phase]: {
					remainingMs: 400,
				},
			});
			expect(later.runtime.items.some(({ item }) => item.uid === U.residue)).toBe(false);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
