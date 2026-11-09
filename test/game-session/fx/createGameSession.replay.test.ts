import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { describe, expect, it } from "vitest";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { Effect } from "effect";
import { spawnItemFx } from "~test/support/spawnItemFx";

import { emitCompletedEventFx } from "./createGameSession.test/fixture";

describe("createGameSessionFx / transition replay", () => {
	it("replays one exact current committed transition and then every later commit in order", async () => {
		const session = await createTestGameSession({
			config: prepareGameConfigFn(createJobTestConfig()),
			tickIntervalMs: 60_000,
		});
		type ObservedTransition = {
			readonly sequence: number;
			readonly previousItems: number | null;
			readonly currentItems: number;
			readonly eventJobIds: ReadonlyArray<string>;
		};
		const transitions: ObservedTransition[] = [];
		let publishReplay: ((transitions: ReadonlyArray<ObservedTransition>) => void) | undefined;
		const replayDelivered = new Promise<ReadonlyArray<ObservedTransition>>((resolve) => {
			publishReplay = resolve;
		});
		let publishAll: ((transitions: ReadonlyArray<ObservedTransition>) => void) | undefined;
		const allDelivered = new Promise<ReadonlyArray<ObservedTransition>>((resolve) => {
			publishAll = resolve;
		});
		const unsubscribe = session.subscribeTransitionsFn((transition) => {
			transitions.push({
				sequence: transition.sequence,
				previousItems: transition.previousRuntime?.items.length ?? null,
				currentItems: transition.runtime.items.length,
				eventJobIds: transition.events.flatMap((event) =>
					"jobId" in event
						? [
								event.jobId,
							]
						: [],
				),
			});
			if (transitions.length === 1)
				publishReplay?.([
					...transitions,
				]);
			if (transitions.length === 3)
				publishAll?.([
					...transitions,
				]);
		});

		try {
			expect(await replayDelivered).toEqual([
				{
					sequence: 0,
					previousItems: null,
					currentItems: 0,
					eventJobIds: [],
				},
			]);

			await Effect.runPromise(
				session.runFx(
					spawnItemFx({
						id: "runtime:transition:ordered",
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
			const beforeEvent = session.getSnapshotFn();
			await Effect.runPromise(session.runFx(emitCompletedEventFx("job:transition:ordered")));
			expect(session.getSnapshotFn()).toBe(beforeEvent);

			expect(await allDelivered).toEqual([
				{
					sequence: 0,
					previousItems: null,
					currentItems: 0,
					eventJobIds: [],
				},
				{
					sequence: 1,
					previousItems: 0,
					currentItems: 1,
					eventJobIds: [],
				},
				{
					sequence: 2,
					previousItems: 1,
					currentItems: 1,
					eventJobIds: [
						"job:transition:ordered",
					],
				},
			]);
			expect(session.getTransitionSnapshotFn().sequence).toBe(2);
			expect(session.getTransitionSnapshotFn().runtime).toBe(session.getSnapshotFn());
		} finally {
			unsubscribe();
			await Effect.runPromise(session.disposeFx);
		}
	});
});
