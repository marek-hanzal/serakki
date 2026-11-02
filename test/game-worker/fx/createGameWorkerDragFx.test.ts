import { Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createGameWorkerDragFx } from "~/game-worker/fx/createGameWorkerDragFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startFx } from "~/game-start/fx/startFx";

const locationFn = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const fixtureFn = async () => {
	const config = prepareGameConfigFn(createJobTestConfig());
	const session = await createTestGameSession({
		config,
		startPaused: true,
	});
	await session.runFn(startFx());
	await session.runFn(
		spawnItemFx({
			id: "source",
			itemUid: "water",
			location: locationFn(0),
		}),
	);
	const scope = Effect.runSync(Scope.make());
	const failures: unknown[] = [];
	const drag = await Effect.runPromise(
		createGameWorkerDragFx({
			session,
			config,
			readBoardEpochFn: () => 4,
			dirtyFn: () => undefined,
			failFn: (cause) => failures.push(cause),
		}).pipe(Scope.provide(scope)),
	);
	const sourceFn = () => {
		const source = session.getSnapshotFn().items.find(({ id }) => id === "source");
		if (source?.location.scope !== "board") throw new Error("Missing source.");
		return {
			itemId: source.id,
			revision: source.revision,
			location: source.location,
		};
	};
	const beginFn = (gestureId: number, revision = sourceFn().revision) =>
		Effect.runPromise(
			drag.beginFx(
				{
					...sourceFn(),
					revision,
					boardEpoch: 4,
					gestureId,
				},
				() => true,
			),
		);
	const reviseFn = (x?: number) =>
		session.runFn(
			modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const items = yield* Effect.forEach(runtime.items, (item) =>
						item.id === "source"
							? reviseRuntimeItemFx({
									item: {
										...item,
										...(x === undefined
											? {}
											: {
													location: locationFn(x),
												}),
									},
								})
							: Effect.succeed(item),
					);
					return [
						undefined,
						{
							...runtime,
							items,
						},
					] as const;
				}),
			),
		);
	return {
		session,
		drag,
		failures,
		sourceFn,
		beginFn,
		reviseFn,
		disposeFn: async () => {
			await Effect.runPromise(drag.closeFx);
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await Effect.runPromise(session.disposeWithoutSaveFx);
		},
	};
};

describe("Worker gesture ownership", () => {
	it("requires an exact initial revision, refreshes a stationary source revision, and settles rejected and accepted drops", async () => {
		const fixture = await fixtureFn();
		try {
			expect(await fixture.beginFn(1, "stale")).toBe(false);
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBeUndefined();
			expect(await fixture.beginFn(2)).toBe(true);
			const held = fixture.session.getSnapshotFn().items[0].movementHoldId;
			expect(held).toEqual(expect.any(String));
			const oldRevision = fixture.sourceFn().revision;
			await fixture.reviseFn();
			fixture.drag.followFn(fixture.session.getSnapshotFn());
			expect(fixture.sourceFn().revision).not.toBe(oldRevision);
			expect(
				await Effect.runPromise(
					fixture.drag.dropFx(
						2,
						{
							kind: "slot",
							location: locationFn(1),
							occupant: null,
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "move",
			});
			expect(fixture.sourceFn().location).toEqual(locationFn(1));
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBeUndefined();
			const movedSequence = fixture.session.getTransitionSnapshotFn().sequence;
			fixture.drag.cancelFn(2);
			expect(fixture.session.getTransitionSnapshotFn().sequence).toBe(movedSequence);
			expect(await fixture.beginFn(3)).toBe(true);
			expect(
				await Effect.runPromise(
					fixture.drag.dropFx(
						3,
						{
							kind: "unsupported",
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "reject",
				reason: "unsupported-target",
			});
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBeUndefined();
			expect(fixture.failures).toEqual([]);
		} finally {
			await fixture.disposeFn();
		}
	});

	it("invalidates same-ID relocation, ignores retired target/cancel messages, and closes the successor hold exactly once", async () => {
		const fixture = await fixtureFn();
		try {
			expect(await fixture.beginFn(1)).toBe(true);
			await fixture.reviseFn(2);
			fixture.drag.followFn(fixture.session.getSnapshotFn());
			expect(
				await Effect.runPromise(fixture.drag.readViewFx(fixture.session.getSnapshotFn())),
			).toMatchObject({
				gestureId: 1,
				state: "invalidated",
				reason: "source-moved",
			});
			await Effect.runPromise(fixture.drag.closeFx);
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBeUndefined();
			expect(await fixture.beginFn(2)).toBe(true);
			const hold = fixture.session.getSnapshotFn().items[0].movementHoldId;
			fixture.drag.cancelFn(1);
			fixture.drag.setTargetFn({
				gestureId: 2,
				targetRevision: 3,
				target: {
					kind: "slot",
					location: locationFn(3),
					occupant: null,
				},
			});
			fixture.drag.setTargetFn({
				gestureId: 2,
				targetRevision: 2,
				target: {
					kind: "unsupported",
				},
			});
			expect(
				await Effect.runPromise(fixture.drag.readViewFx(fixture.session.getSnapshotFn())),
			).toMatchObject({
				gestureId: 2,
				targetRevision: 3,
				preview: {
					kind: "move",
				},
			});
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBe(hold);
			const before = fixture.session.getTransitionSnapshotFn().sequence;
			await Effect.runPromise(fixture.drag.closeFx);
			await Effect.runPromise(fixture.drag.closeFx);
			expect(fixture.session.getTransitionSnapshotFn().sequence).toBe(before + 1);
			expect(fixture.session.getSnapshotFn().items[0].movementHoldId).toBeUndefined();
			expect(fixture.failures).toEqual([]);
		} finally {
			await fixture.disposeFn();
		}
	});
});
