import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import {
	configFn,
	drop,
	navigateNestedInventoryFx,
	navigateOwnerFx,
	nestedConfigFn,
} from "./SelfDropOwnership.test/fixture";
import { Effect } from "effect";
import { match, P } from "ts-pattern";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeInvalidError } from "~/game-runtime/error/RuntimeInvalidError";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { completeJobTransitionFx } from "~/production-job/fx/completeJobTransitionFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	originFn,
	settleFx,
	spawnOwnerFx,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";

it("blocks Previous Self Drop into its own room while retaining ready work and allowing a different owner", async () => {
	const config = configFn();
	await Effect.runPromise(
		Effect.gen(function* () {
			const actor = yield* spawnOwnerFx();
			const guest = yield* spawnItemFx({
				itemUid: U.owner,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* navigateOwnerFx(actor.id);
			const before = yield* readRuntimeFx();
			const ownerBefore = before.items.find(({ id }) => id === actor.id);
			const room = readSpaceInstanceIdFn({
				spaces: before.spaces,
				spaceUid: U.room2,
				ownerItemId: actor.id,
			});
			expect(room).toBeDefined();
			expect(before.previousSpace).toBe(room);
			yield* startLineFx({
				ownerItemId: actor.id,
				productionUid: U.run,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.items.find(({ id }) => id === actor.id)).toEqual(ownerBefore);
			expect(blocked.jobs.filter(({ ownerItemId }) => ownerItemId === actor.id)).toHaveLength(
				1,
			);
			const transitions = yield* CommittedTransitionsFx;
			const committed = yield* transitions.read;
			expect(committed.events.some((event) => event.type === "item:placed")).toBe(false);
			expect(committed.events.some((event) => event.type === "job:completed")).toBe(false);
			const snapshot = fromRuntimeFn({
				runtime: blocked,
			});
			expect(yield* settleFx(drop, actor.id)).toMatchObject({
				type: "block",
				error: {
					_tag: "DropDestinationUnavailableError",
					reason: "self-inventory",
				},
			});
			expect(
				fromRuntimeFn({
					runtime: yield* readRuntimeFx(),
				}),
			).toEqual(snapshot);
			expect(yield* transitions.read).toBe(committed);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.items.find(({ id }) => id === actor.id)).toEqual(ownerBefore);
			expect(retried.jobs).toEqual(blocked.jobs);
			yield* startLineFx({
				ownerItemId: guest.id,
				productionUid: U.run,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
			const legal = yield* readRuntimeFx();
			expect(legal.items.find(({ id }) => id === guest.id)?.location).toMatchObject({
				space: room,
			});
			expect(legal.items.find(({ id }) => id === actor.id)).toEqual(ownerBefore);
			expect(
				yield* checkRuntimeFx({
					runtime: legal,
				}),
			).toEqual({
				issues: [],
			});
			const captured = yield* (yield* RuntimeStoreFx).readCheckpoint;
			const checkpoint = CheckpointSchema.parse(JSON.parse(JSON.stringify(captured)));
			const restored = yield* Effect.gen(function* () {
				return yield* (yield* RuntimeStoreFx).readCheckpoint;
			}).pipe(
				useGameFx({
					config,
					checkpoint,
				}),
			);
			expect(restored).toEqual(checkpoint);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("blocks Previous Self Drop into a nested owned room and rejects the resulting cycle on load", async () => {
	const config = nestedConfigFn();
	await Effect.runPromise(
		Effect.gen(function* () {
			const issues = yield* validateGameConfigFx({
				config,
				provenance: {
					items: {},
				},
			});
			expect(issues.filter(({ severity }) => severity === "error")).toEqual([]);
			const actor = yield* spawnOwnerFx();
			const { outerSpace, innerSpace, nestedId } = yield* navigateNestedInventoryFx(actor.id);
			const before = yield* readRuntimeFx();
			const savedCheckpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
			const owner = before.items.find(({ id }) => id === actor.id);
			expect(before.currentSpace).toBe(originFn(before).space);
			expect(before.previousSpace).toBe(innerSpace);
			expect(
				readSpaceInstanceIdFn({
					spaces: before.spaces,
					spaceUid: U.room2,
					ownerItemId: actor.id,
				}),
			).toBe(outerSpace);
			expect(before.items.find(({ id }) => id === nestedId)).toMatchObject({
				location: {
					space: outerSpace,
				},
			});
			expect(
				readSpaceInstanceIdFn({
					spaces: before.spaces,
					spaceUid: U.room2,
					ownerItemId: nestedId,
				}),
			).toBe(innerSpace);

			yield* startLineFx({
				ownerItemId: actor.id,
				productionUid: U.run,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: SimulationStepMs,
			});
			const blocked = yield* readRuntimeFx();
			const job = blocked.jobs.find(({ ownerItemId }) => ownerItemId === actor.id);
			expect(blocked.items.find(({ id }) => id === actor.id)).toEqual(owner);
			expect(job?.remainingMs).toBe(0);
			if (job === undefined) return yield* Effect.die("Expected the ready blocked Job.");
			const completion = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const result = yield* completeJobTransitionFx({
						jobId: job.id,
						runtime: blocked,
					}).pipe(Effect.result);
					return [
						result,
						runtime,
						[],
					] as const;
				}),
			);
			expect(completion).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "DropDestinationUnavailableError",
					reason: "self-inventory",
				},
			});
			const transitions = yield* CommittedTransitionsFx;
			const eventTypes = (yield* transitions.read).events.map(({ type }) => type);
			expect(eventTypes).not.toContain("item:placed");
			expect(eventTypes).not.toContain("job:completed");

			const state = structuredClone(savedCheckpoint.state);
			const savedOwner = state.items.find(({ id }) => id === actor.id);
			if (savedOwner === undefined) return yield* Effect.die("Expected the saved owner.");
			savedOwner.location = {
				...originFn(before),
				space: innerSpace,
				position: {
					x: 1,
					y: 0,
				},
			};
			const cyclicCheckpoint = CheckpointSchema.parse(
				JSON.parse(
					JSON.stringify({
						...savedCheckpoint,
						state,
					}),
				),
			);
			const hydration = yield* fromStateFx({
				state: cyclicCheckpoint.state,
			}).pipe(Effect.result);
			const failure = yield* match(hydration)
				.with(
					{
						_tag: "Failure",
						failure: P.instanceOf(RuntimeInvalidError),
					},
					({ failure }) => Effect.succeed(failure),
				)
				.otherwise(() => Effect.die("Expected hydration to reject cyclic containment."));
			expect(failure.result.issues).toMatchObject([
				{
					type: "space:inventory",
					reason: "self-contained",
					itemId: actor.id,
					space: innerSpace,
				},
				{
					type: "space:inventory",
					reason: "self-contained",
					itemId: nestedId,
					space: outerSpace,
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
