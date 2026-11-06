import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import {
	configFn,
	drop,
	navigateNestedInventoryFx,
	navigateOwnerFx,
	nestedConfigFn,
} from "./SelfDropOwnership.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { abortJobRuntimeFx } from "~/production-job/fx/abortJobRuntimeFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { origin, settleFx, spawnOwnerFx } from "./OutcomeSettlement.test/fixture";

it("blocks Previous Self Drop into its own room while retaining ready work and allowing a different owner", async () => {
	const config = configFn();
	await Effect.runPromise(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnItemFx({
				id: "guest-live",
				itemUid: "owner",
				location: {
					...origin,
					position: {
						x: 1,
						y: 0,
					},
				},
			});
			yield* navigateOwnerFx;
			const before = yield* readRuntimeFx();
			const ownerBefore = before.items.find(({ id }) => id === "owner-live");
			const room = ownerBefore?.inventories?.["room-2"];
			expect(room).toBeDefined();
			expect(before.previousSpace).toBe(room);
			yield* enqueueDefaultLineFx({
				ownerItemId: "owner-live",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.items.find(({ id }) => id === "owner-live")).toEqual(ownerBefore);
			expect(
				blocked.jobs.filter(({ ownerItemId }) => ownerItemId === "owner-live"),
			).toHaveLength(1);
			const transitions = yield* CommittedTransitionsFx;
			const committed = yield* transitions.read;
			expect(committed.events.some((event) => event.type === "item:placed")).toBe(false);
			expect(committed.events.some((event) => event.type === "job:completed")).toBe(false);
			const snapshot = fromRuntimeFn({
				runtime: blocked,
			});
			expect(yield* settleFx(drop)).toMatchObject({
				type: "block",
				error: {
					_tag: "DropDestinationUnavailableError",
					reason: "self-inventory",
					cause: {
						reason: "inventory:self",
					},
				},
			});
			expect(
				fromRuntimeFn({
					runtime: yield* readRuntimeFx(),
				}),
			).toEqual(snapshot);
			expect(yield* transitions.read).toBe(committed);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.items.find(({ id }) => id === "owner-live")).toEqual(ownerBefore);
			expect(retried.jobs).toEqual(blocked.jobs);
			yield* enqueueDefaultLineFx({
				ownerItemId: "guest-live",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const legal = yield* readRuntimeFx();
			expect(legal.items.find(({ id }) => id === "guest-live")?.location).toMatchObject({
				scope: "board",
				space: room,
			});
			expect(legal.items.find(({ id }) => id === "owner-live")).toEqual(ownerBefore);
			expect(
				yield* checkRuntimeFx({
					runtime: legal,
				}),
			).toEqual({
				issues: [],
			});
			const state = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: legal,
						}),
					),
				),
			);
			expect(
				fromRuntimeFn({
					runtime: yield* fromStateFx({
						state,
					}),
				}),
			).toEqual(state);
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
			yield* spawnOwnerFx();
			const { outerSpace, innerSpace, nestedId } = yield* navigateNestedInventoryFx;
			const before = yield* readRuntimeFx();
			const owner = before.items.find(({ id }) => id === "owner-live");
			expect(before.currentSpace).toBe(origin.space);
			expect(before.previousSpace).toBe(innerSpace);
			expect(owner?.inventories?.["room-2"]).toBe(outerSpace);
			expect(before.items.find(({ id }) => id === nestedId)).toMatchObject({
				location: {
					scope: "board",
					space: outerSpace,
				},
				inventories: {
					"room-2": innerSpace,
				},
			});

			yield* enqueueDefaultLineFx({
				ownerItemId: "owner-live",
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const blocked = yield* readRuntimeFx();
			const job = blocked.jobs.find(({ ownerItemId }) => ownerItemId === "owner-live");
			expect(blocked.items.find(({ id }) => id === "owner-live")).toEqual(owner);
			expect(job?.remainingMs).toBe(0);
			if (job === undefined) return yield* Effect.die("Expected the ready blocked Job.");
			expect(
				yield* attemptJobCompletionFx({
					jobId: job.id,
					runtime: blocked,
				}),
			).toMatchObject({
				type: "blocked",
				error: {
					_tag: "DropDestinationUnavailableError",
					reason: "self-inventory",
				},
			});
			const transitions = yield* CommittedTransitionsFx;
			const eventTypes = (yield* transitions.read).events.map(({ type }) => type);
			expect(eventTypes).not.toContain("item:placed");
			expect(eventTypes).not.toContain("job:completed");

			const state = fromRuntimeFn({
				runtime: before,
			});
			const savedOwner = state.items.find(({ id }) => id === "owner-live");
			if (savedOwner === undefined) return yield* Effect.die("Expected the saved owner.");
			savedOwner.location = {
				...origin,
				space: innerSpace,
				position: {
					x: 1,
					y: 0,
				},
			};
			const cyclicState = StateSchema.parse(JSON.parse(JSON.stringify(state)));
			const hydration = yield* fromStateFx({
				state: cyclicState,
			}).pipe(Effect.result);
			if (hydration._tag !== "Failure" || hydration.failure._tag !== "RuntimeInvalidError")
				return yield* Effect.die("Expected hydration to reject cyclic containment.");
			expect(hydration.failure.result.issues).toMatchObject([
				{
					type: "space:inventory",
					reason: "self-contained",
					itemId: "owner-live",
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

it("retains a reservation when a busy producer reaches the reserved owner's room before completion", async () => {
	const config = configFn();
	await Effect.runPromise(
		Effect.gen(function* () {
			expect(
				(yield* validateGameConfigFx({
					config,
					provenance: {
						items: {},
					},
				})).filter(({ severity }) => severity === "error"),
			).toEqual([]);
			yield* spawnOwnerFx();
			for (const [id, itemUid, x] of [
				[
					"producer-live",
					"producer",
					1,
				],
				[
					"portal-live",
					"portal",
					2,
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid,
					location: {
						...origin,
						position: {
							x,
							y: 0,
						},
					},
				});
			yield* navigateOwnerFx;
			const room = (yield* readRuntimeFx()).items.find(({ id }) => id === "owner-live")
				?.inventories?.["room-2"];
			if (room === undefined) return yield* Effect.die("Expected the owner's room.");
			yield* enqueueDefaultLineFx({
				ownerItemId: "producer-live",
			});
			let staged = yield* readRuntimeFx();
			for (
				let ticks = 0;
				ticks < 30 &&
				!staged.jobs.some(({ ownerItemId }) => ownerItemId === "producer-live");
				ticks++
			) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				staged = yield* readRuntimeFx();
			}
			const job = staged.jobs.find(({ ownerItemId }) => ownerItemId === "producer-live");
			const reservation = staged.items.find(({ id }) => id === "owner-live");
			const producer = staged.items.find(({ id }) => id === "producer-live");
			const portal = staged.items.find(({ id }) => id === "portal-live");
			if (
				job === undefined ||
				reservation === undefined ||
				producer === undefined ||
				portal === undefined
			)
				return yield* Effect.die("Expected active work and exact actors.");
			expect(job.remainingMs).toBeGreaterThan(0);
			expect(reservation.location).toMatchObject({
				scope: "reserved",
				jobId: job.id,
			});
			yield* applyReceiveItemsFx({
				sourceItemId: producer.id,
				sourceRevision: producer.revision,
				targetItemId: portal.id,
				targetRevision: portal.revision,
			});
			const transported = yield* readRuntimeFx();
			expect(transported.items.find(({ id }) => id === producer.id)?.location).toMatchObject({
				scope: "board",
				space: room,
			});
			expect(
				yield* checkRuntimeFx({
					runtime: transported,
				}),
			).toEqual({
				issues: [],
			});
			let ready = transported;
			for (
				let ticks = 0;
				ticks < 30 && ready.jobs.find(({ id }) => id === job.id)?.remainingMs !== 0;
				ticks++
			) {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: BackgroundSimulationWindowMs,
				});
				ready = yield* readRuntimeFx();
			}
			expect(ready.jobs.find(({ id }) => id === job.id)).toMatchObject({
				remainingMs: 0,
			});
			expect(ready.items.find(({ id }) => id === reservation.id)).toEqual(reservation);
			const completion = yield* attemptJobCompletionFx({
				jobId: job.id,
				runtime: ready,
			});
			expect(completion).toMatchObject({
				type: "blocked",
				error: {
					_tag: "PlacementUnavailableError",
					reason: "inventory:self",
				},
			});
			expect(completion.runtime).toBe(ready);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: BackgroundSimulationWindowMs,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.jobs).toEqual(ready.jobs);
			expect(retried.items.find(({ id }) => id === reservation.id)).toEqual(reservation);
			const transitions = yield* CommittedTransitionsFx;
			expect((yield* transitions.read).events).toEqual([]);
			for (const x of [
				0,
				1,
				2,
			]) {
				if (
					retried.items.some(
						({ location }) =>
							location.scope === "board" &&
							location.space === room &&
							location.position.x === x,
					)
				)
					continue;
				yield* spawnItemFx({
					id: `filler-${x}`,
					itemUid: "reward",
					location: {
						...origin,
						space: room,
						position: {
							x,
							y: 0,
						},
					},
				});
			}
			const full = yield* readRuntimeFx();
			const fullTransition = yield* transitions.read;
			expect(
				yield* attemptJobCompletionFx({
					jobId: job.id,
					runtime: full,
				}),
			).toMatchObject({
				type: "blocked",
				error: {
					reason: "inventory:self",
				},
			});
			expect(
				yield* abortJobRuntimeFx({
					jobId: job.id,
					reason: "player-cancelled",
					runtime: full,
				}).pipe(Effect.result),
			).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "PlacementUnavailableError",
					reason: "inventory:self",
				},
			});
			expect(yield* readRuntimeFx()).toBe(full);
			expect(yield* transitions.read).toBe(fullTransition);
			expect(
				yield* checkRuntimeFx({
					runtime: full,
				}),
			).toEqual({
				issues: [],
			});
			const state = StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: full,
						}),
					),
				),
			);
			expect(
				fromRuntimeFn({
					runtime: yield* fromStateFx({
						state,
					}),
				}),
			).toEqual(state);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
