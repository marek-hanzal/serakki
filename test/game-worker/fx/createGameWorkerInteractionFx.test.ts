import { Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { createTestGameSession } from "~test/support/createTestGameSession";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { createGameWorkerInteractionFx } from "~/game-worker/fx/createGameWorkerInteractionFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { startFx } from "~/game-start/fx/startFx";

const locationFn = (x: number) => ({
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});
const fixtureFn = async (source = createJobTestConfig()) => {
	const config = prepareGameConfigFn(source);
	const session = await createTestGameSession({
		config,
		startPaused: true,
	});
	await Effect.runPromise(session.runFx(startFx()));
	await Effect.runPromise(
		session.runFx(
			spawnItemFx({
				id: "source",
				itemUid: "water",
				location: locationFn(0),
			}),
		),
	);
	const scope = Effect.runSync(Scope.make());
	const failures: unknown[] = [];
	let simpleMode = false;
	const interaction = await Effect.runPromise(
		createGameWorkerInteractionFx({
			readSimpleModeFn: () => simpleMode,
			session,
			config,
			dirtyFn: () => undefined,
			failFn: (cause) => failures.push(cause),
		}).pipe(Scope.provide(scope)),
	);
	const sourceFn = () => {
		const source = session.getSnapshotFn().items.find(({ id }) => id === "source");
		if (source === undefined) throw new Error("Missing source.");
		return {
			itemId: source.id,
			itemUid: source.item.uid,
			location: source.location,
		};
	};
	const beginFn = (interactionId: number, itemUid = sourceFn().itemUid) =>
		Effect.runPromise(
			interaction.startFx(
				{
					interactionId,
					origin: {
						kind: "tool",
					},
					source: {
						...sourceFn(),
						itemUid,
					},
				},
				() => true,
			),
		);
	const reviseFn = (x?: number, itemUid?: string) =>
		Effect.runPromise(
			session.runFx(
				modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const replacement =
							itemUid === undefined ? undefined : config.itemById.get(itemUid);
						if (itemUid !== undefined && replacement === undefined)
							throw new Error("Missing replacement definition.");
						const items = yield* Effect.forEach(runtime.items, (item) =>
							item.id === "source"
								? reviseRuntimeItemFx({
										item: {
											...item,
											...(replacement === undefined
												? {}
												: {
														item: replacement,
													}),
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
			),
		);
	return {
		setSimpleModeFn: (enabled: boolean) => {
			simpleMode = enabled;
		},
		session,
		interaction,
		failures,
		sourceFn,
		beginFn,
		reviseFn,
		disposeFn: async () => {
			await Effect.runPromise(interaction.closeFx);
			await Effect.runPromise(Scope.close(scope, Exit.void));
			await Effect.runPromise(session.disposeWithoutSaveFx);
		},
	};
};

describe("Worker item interaction ownership", () => {
	it("retires an active gesture after fatal gameplay admission closes without blocking disposal", async () => {
		const fixture = await fixtureFn();
		try {
			expect(await fixture.beginFn(1)).toBe(true);
			fixture.session.failStopFn("presentation", new Error("Retire the gesture"));
			await Effect.runPromise(fixture.session.awaitFatalQuiescenceFx);
			await Effect.runPromise(fixture.interaction.closeFx);
			expect(fixture.interaction.captureViewFn()).toBeNull();
			expect(fixture.failures).toEqual([]);
		} finally {
			await fixture.disposeFn();
		}
	});
	it("resolves candidates and direct intent in the source Space independently of the displayed Board", async () => {
		const base = createJobTestConfig();
		const fixture = await fixtureFn(
			GameConfigSchema.parse({
				...base,
				start: {
					...base.start,
					currentSpaceUid: "remote",
					initialSpaceUids: [
						"home",
						"remote",
						"initial",
					],
				},
				items: {
					...base.items,
					water: {
						...base.items.water,
						interactions: [
							{
								uid: "apply:tool",
								on: "apply",
								selector: {
									type: "item",
									itemUid: "tool",
								},
							},
						],
					},
					forge: {
						...base.items.forge,
						interactions: [
							{
								uid: "apply:water",
								on: "apply",
								selector: {
									type: "item",
									itemUid: "water",
								},
							},
							{
								uid: "receive:water",
								on: "receive",
								selector: {
									type: "item",
									itemUid: "water",
								},
							},
						],
					},
					unmatched: {
						...base.items.tool,
						uid: "unmatched",
						interactions: [
							{
								uid: "receive:forge",
								on: "receive",
								selector: {
									type: "item",
									itemUid: "forge",
								},
							},
						],
					},
				},
			}),
		);
		try {
			const readViewFn = () =>
				Effect.runPromise(
					fixture.interaction.readViewFx(
						fixture.session.getSnapshotFn(),
						fixture.interaction.captureViewFn(),
					),
				);
			for (const [index, itemUid] of [
				"tool",
				"forge",
				"unmatched",
			].entries())
				await Effect.runPromise(
					fixture.session.runFx(
						spawnItemFx({
							id: itemUid,
							itemUid,
							location: locationFn(index + 1),
						}),
					),
				);
			await Effect.runPromise(
				fixture.session.runFx(
					spawnItemFx({
						id: "offscreen-tool",
						itemUid: "tool",
						location: {
							...locationFn(0),
							space: readSpaceInstanceIdFn({
								spaceUid: "remote",
							}),
						},
					}),
				),
			);
			fixture.setSimpleModeFn(true);
			expect(await fixture.beginFn(1)).toBe(true);
			const held = fixture.session
				.getSnapshotFn()
				.items.find(({ id }) => id === "source")?.itemHoldId;
			expect(held).toEqual(expect.any(String));
			await Effect.runPromise(
				fixture.session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								currentSpace: readSpaceInstanceIdFn({
									spaceUid: "initial",
								}),
							},
						] as const),
					),
				),
			);
			fixture.interaction.followFn(fixture.session.getSnapshotFn());
			const target = fixture.session
				.getSnapshotFn()
				.items.find((item) => item.id === "forge");
			if (target === undefined) throw new Error("Missing Receive target.");
			fixture.interaction.setTargetFn({
				interactionId: 1,
				targetRevision: 1,
				target: {
					kind: "slot",
					location: target.location,
					occupant: {
						itemId: target.id,
						itemUid: target.item.uid,
					},
				},
			});
			const view = await readViewFn();
			expect(GameViewSchema.shape.interaction.parse(structuredClone(view))).toMatchObject({
				state: "active",
				preview: {
					kind: "interaction",
				},
				assistance: {
					enabled: true,
					candidateItemIds: [
						"tool",
						"forge",
					],
				},
			});
			await Effect.runPromise(
				fixture.session.runFx(
					modifyRuntimeFx((runtime) =>
						relocateBoardItemFx({
							runtime,
							itemId: "tool",
							originItemId: "tool",
							origin: {
								...locationFn(1),
								space: readSpaceInstanceIdFn({
									spaceUid: "remote",
								}),
							},
						}).pipe(
							Effect.map(
								(moved) =>
									[
										undefined,
										moved.runtime,
										moved.events,
									] as const,
							),
						),
					),
				),
			);
			expect(await readViewFn()).toMatchObject({
				state: "active",
				assistance: {
					enabled: true,
					candidateItemIds: [
						"forge",
					],
				},
			});
			await Effect.runPromise(fixture.interaction.cancelFx(1));
			expect(
				await Effect.runPromise(
					fixture.interaction.startFx(
						{
							interactionId: 2,
							origin: {
								kind: "tool",
							},
							source: {
								itemId: target.id,
								itemUid: target.item.uid,
								location: target.location,
							},
						},
						() => true,
					),
				),
			).toBe(true);
			expect(await readViewFn()).toMatchObject({
				state: "active",
				sourceItemId: "forge",
				assistance: {
					enabled: true,
					candidateItemIds: [
						"source",
						"unmatched",
					],
				},
			});
			await Effect.runPromise(fixture.interaction.cancelFx(2));
			expect(
				await Effect.runPromise(
					fixture.interaction.executeFx(
						{
							kind: "semantic",
							origin: {
								kind: "tool",
							},
							source: fixture.sourceFn(),
							target: {
								kind: "slot",
								location: locationFn(4),
								occupant: null,
							},
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "move",
			});
			expect(fixture.sourceFn().location).toEqual(locationFn(4));
			expect(
				fixture.session.getSnapshotFn().items.find(({ id }) => id === "source")?.itemHoldId,
			).toBeUndefined();
			expect(await readViewFn()).toBeNull();
		} finally {
			await fixture.disposeFn();
		}
	});
	it("requires the exact Item definition, tolerates stationary revision changes, and settles rejected and accepted drops", async () => {
		const fixture = await fixtureFn();
		try {
			expect(await fixture.beginFn(1, "stale")).toBe(false);
			expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
			expect(await fixture.beginFn(2)).toBe(true);
			const held = fixture.session.getSnapshotFn().items[0].itemHoldId;
			expect(held).toEqual(expect.any(String));
			const oldRevision = fixture.session.getSnapshotFn().items[0].revision;
			await fixture.reviseFn();
			fixture.interaction.followFn(fixture.session.getSnapshotFn());
			expect(fixture.session.getSnapshotFn().items[0].revision).not.toBe(oldRevision);
			expect(
				await Effect.runPromise(
					fixture.interaction.executeFx(
						{
							kind: "active",
							interactionId: 2,
							target: {
								kind: "slot",
								location: locationFn(1),
								occupant: null,
							},
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "move",
			});
			expect(fixture.sourceFn().location).toEqual(locationFn(1));
			expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
			const movedSequence = fixture.session.getTransitionSnapshotFn().sequence;
			await Effect.runPromise(fixture.interaction.cancelFx(2));
			expect(fixture.session.getTransitionSnapshotFn().sequence).toBe(movedSequence);
			expect(await fixture.beginFn(3)).toBe(true);
			expect(
				await Effect.runPromise(
					fixture.interaction.executeFx(
						{
							kind: "active",
							interactionId: 3,
							target: {
								kind: "slot",
								location: locationFn(100),
								occupant: null,
							},
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "reject",
				reason: "invalid-target",
			});
			expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
			expect(fixture.failures).toEqual([]);
		} finally {
			await fixture.disposeFn();
		}
	});

	it.each([
		{
			x: 2,
			itemUid: undefined,
			reason: "source-moved",
		},
		{
			x: undefined,
			itemUid: "tool",
			reason: "source-unavailable",
		},
	])(
		"invalidates same-ID change $reason, ignores retired messages, and closes the successor hold exactly once",
		async ({ x, itemUid, reason }) => {
			const fixture = await fixtureFn();
			try {
				expect(await fixture.beginFn(1)).toBe(true);
				await fixture.reviseFn(x, itemUid);
				fixture.interaction.followFn(fixture.session.getSnapshotFn());
				expect(
					await Effect.runPromise(
						fixture.interaction.readViewFx(
							fixture.session.getSnapshotFn(),
							fixture.interaction.captureViewFn(),
						),
					),
				).toMatchObject({
					interactionId: 1,
					state: "invalidated",
					reason,
				});
				await Effect.runPromise(fixture.interaction.closeFx);
				expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
				expect(await fixture.beginFn(2)).toBe(true);
				const hold = fixture.session.getSnapshotFn().items[0].itemHoldId;
				await Effect.runPromise(fixture.interaction.cancelFx(1));
				fixture.interaction.setTargetFn({
					interactionId: 2,
					targetRevision: 3,
					target: {
						kind: "slot",
						location: locationFn(3),
						occupant: null,
					},
				});
				fixture.interaction.setTargetFn({
					interactionId: 2,
					targetRevision: 2,
					target: null,
				});
				expect(
					await Effect.runPromise(
						fixture.interaction.readViewFx(
							fixture.session.getSnapshotFn(),
							fixture.interaction.captureViewFn(),
						),
					),
				).toMatchObject({
					interactionId: 2,
					targetRevision: 3,
					preview: {
						kind: "move",
					},
				});
				fixture.interaction.setTargetFn({
					interactionId: 2,
					targetRevision: 4,
					target: null,
				});
				fixture.interaction.setTargetFn({
					interactionId: 2,
					targetRevision: 3,
					target: {
						kind: "slot",
						location: locationFn(3),
						occupant: null,
					},
				});
				expect(
					await Effect.runPromise(
						fixture.interaction.readViewFx(
							fixture.session.getSnapshotFn(),
							fixture.interaction.captureViewFn(),
						),
					),
				).toMatchObject({
					targetRevision: 4,
					preview: null,
				});
				expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBe(hold);
				const before = fixture.session.getTransitionSnapshotFn().sequence;
				await Effect.runPromise(fixture.interaction.closeFx);
				await Effect.runPromise(fixture.interaction.closeFx);
				expect(fixture.session.getTransitionSnapshotFn().sequence).toBe(before + 1);
				expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
				expect(fixture.failures).toEqual([]);
			} finally {
				await fixture.disposeFn();
			}
		},
	);
});
