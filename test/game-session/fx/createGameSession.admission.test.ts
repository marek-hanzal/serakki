import { startFx } from "~/game-start/fx/startFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { Effect } from "effect";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { waitFor } from "./createGameSession.test/fixture";

describe("createGameSessionFx / synchronous admission", () => {
	it("closes a subscription when disposal starts reentrantly during its replay", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		await Effect.runPromise(session.runFx(startFx()));
		let replayedTransitions = 0;
		let disposing: Promise<void> | undefined;
		const unsubscribe = session.subscribeTransitionsFn(() => {
			replayedTransitions += 1;
			disposing ??= Effect.runPromise(session.disposeFx);
		});

		try {
			expect(replayedTransitions).toBe(1);
			expect(disposing).toBeDefined();
			await disposing;
			expect(() => unsubscribe()).not.toThrow();
			expect(replayedTransitions).toBe(1);
			expect(session.getFatalErrorFn()).toBeNull();
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("opens runtime subscriptions synchronously while a mutation is still planning", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		await Effect.runPromise(session.runFx(startFx()));
		let markPlanningEntered: (() => void) | undefined;
		let releasePlanning: (() => void) | undefined;
		const planningEntered = new Promise<void>((resolve) => {
			markPlanningEntered = resolve;
		});
		const planningGate = new Promise<void>((resolve) => {
			releasePlanning = resolve;
		});
		let notifications = 0;

		try {
			const pending = Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.promise(async () => {
							markPlanningEntered?.();
							await planningGate;

							return [
								undefined,
								{
									...runtime,
								},
							] as const;
						}),
					),
				),
			);
			await planningEntered;

			const unsubscribe = session.subscribeFn(() => {
				notifications += 1;
			});

			try {
				releasePlanning?.();
				await pending;
				await waitFor(() => notifications === 1);
			} finally {
				unsubscribe();
			}
		} finally {
			releasePlanning?.();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("opens event subscriptions synchronously while a mutation is still planning", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		await Effect.runPromise(session.runFx(startFx()));
		let markPlanningEntered: (() => void) | undefined;
		let releasePlanning: (() => void) | undefined;
		const planningEntered = new Promise<void>((resolve) => {
			markPlanningEntered = resolve;
		});
		const planningGate = new Promise<void>((resolve) => {
			releasePlanning = resolve;
		});
		const jobIds: string[] = [];

		try {
			const pending = Effect.runPromise(
				session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.promise(async () => {
							markPlanningEntered?.();
							await planningGate;

							return [
								undefined,
								runtime,
								[
									{
										type: GameEventEnumSchema.enum.JobCompleted,
										space: readSpaceInstanceIdFn({
											spaceUid: "home",
										}),
										itemUid: "owner",
										jobId: "job:event:planned",
										ownerItemId: "owner:event:planned",
										productionUid: "line:event:planned",
									},
								],
							] as const;
						}),
					),
				),
			);
			await planningEntered;

			const unsubscribe = session.subscribeEventsFn((batch) => {
				jobIds.push(
					...batch.events.flatMap((event) =>
						"jobId" in event
							? [
									event.jobId,
								]
							: [],
					),
				);
			});

			try {
				releasePlanning?.();
				await pending;
				await waitFor(() => jobIds.length === 1);
				expect(jobIds).toEqual([
					"job:event:planned",
				]);
			} finally {
				unsubscribe();
			}
		} finally {
			releasePlanning?.();
			await Effect.runPromise(session.disposeFx);
		}
	});
	it("exposes a committed command runtime synchronously when run resolves", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		await Effect.runPromise(session.runFx(startFx()));
		const initial = session.getSnapshotFn();
		let notifications = 0;
		const unsubscribe = session.subscribeFn(() => {
			notifications += 1;
		});

		try {
			const item = await Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:water:ui",
						itemUid: "water",
						location: {
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: 0,
								y: 0,
							},
						},
					}),
				),
			);

			const committed = session.getSnapshotFn();
			expect(committed).not.toBe(initial);
			expect(committed.items.some((candidate) => candidate.id === item.id)).toBe(true);
			expect(committed.items).toHaveLength(1);
			await waitFor(() => notifications === 1);
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
