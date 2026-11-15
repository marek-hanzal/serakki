import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect, Exit, Scope } from "effect";
import { describe, expect, it } from "vitest";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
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

const fixtureFn = async (source = createJobTestConfig()) => {
	const config = prepareGameConfigFn(source);
	const session = await createTestGameSession({
		config,
		startPaused: true,
	});
	await Effect.runPromise(session.runFx(startFx()));
	const sourceItem = await Effect.runPromise(
		session.runFx(
			spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			}),
		),
	);
	const spaceFn = (spaceUid: number) => {
		const space = readSpaceInstanceIdFn({
			spaces: session.getSnapshotFn().spaces,
			spaceUid,
		});
		if (space === undefined) throw new Error("Expected initialized fixture room");
		return space;
	};
	const locationFn = (x: number) => ({
		space: spaceFn(U.home),
		position: {
			x,
			y: 0,
		},
	});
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
		const source = session.getSnapshotFn().items.find(({ id }) => id === sourceItem.id);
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
	const reviseFn = (x?: number, itemUid?: number) =>
		Effect.runPromise(
			session.runFx(
				modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const replacement =
							itemUid === undefined ? undefined : config.itemById.get(itemUid);
						if (itemUid !== undefined && replacement === undefined)
							throw new Error("Missing replacement definition.");
						const items = yield* Effect.forEach(runtime.items, (item) =>
							item.id === sourceItem.id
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
		sourceItem,
		spaceFn,
		locationFn,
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
					currentSpaceUid: U.remote,
					initialSpaceUids: [
						U.home,
						U.remote,
						U.initial,
					],
				},
				items: {
					...base.items,
					[U.water]: {
						...base.items[U.water],
						interactions: [
							{
								uid: 1101,
								on: "apply",
								selector: {
									type: "item",
									itemUid: U.tool,
								},
							},
						],
					},
					[U.forge]: {
						...base.items[U.forge],
						interactions: [
							{
								uid: 1102,
								on: "apply",
								selector: {
									type: "item",
									itemUid: U.water,
								},
							},
							{
								uid: 1103,
								on: "receive",
								selector: {
									type: "item",
									itemUid: U.water,
								},
							},
						],
					},
					[14]: {
						...base.items[U.tool],
						...timeConditions({
							daytime: 1031,
							daytimeRuleSet: 1032,
							nighttime: 1033,
							nighttimeRuleSet: 1034,
						}),
						uid: 14,
						interactions: [
							{
								uid: 1104,
								on: "receive",
								selector: {
									type: "item",
									itemUid: U.forge,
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
			const targets = [];
			for (const [index, itemUid] of [
				U.tool,
				U.forge,
				14,
			].entries())
				targets.push(
					await Effect.runPromise(
						fixture.session.runFx(
							spawnItemFx({
								itemUid,
								spaceUid: U.home,
								position: {
									x: index + 1,
									y: 0,
								},
							}),
						),
					),
				);
			const [tool, target, unmatched] = targets;
			if (tool === undefined || target === undefined || unmatched === undefined)
				throw new Error("Expected all fixture targets");
			await Effect.runPromise(
				fixture.session.runFx(
					spawnItemFx({
						itemUid: U.tool,
						spaceUid: U.remote,
						position: {
							x: 0,
							y: 0,
						},
					}),
				),
			);
			fixture.setSimpleModeFn(true);
			expect(await fixture.beginFn(1)).toBe(true);
			const held = fixture.session
				.getSnapshotFn()
				.items.find(({ id }) => id === fixture.sourceItem.id)?.itemHoldId;
			expect(held).toEqual(expect.any(Number));
			await Effect.runPromise(
				fixture.session.runFx(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								currentSpace: fixture.spaceFn(U.initial),
							},
						] as const),
					),
				),
			);
			fixture.interaction.followFn(fixture.session.getSnapshotFn());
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
						tool.id,
						target.id,
					],
				},
			});
			await Effect.runPromise(
				fixture.session.runFx(
					modifyRuntimeFx((runtime) =>
						relocateBoardItemFx({
							runtime,
							itemId: tool.id,
							originItemId: tool.id,
							origin: {
								...fixture.locationFn(1),
								space: fixture.spaceFn(U.remote),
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
						target.id,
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
				sourceItemId: target.id,
				assistance: {
					enabled: true,
					candidateItemIds: [
						fixture.sourceItem.id,
						unmatched.id,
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
								location: fixture.locationFn(4),
								occupant: null,
							},
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "move",
			});
			expect(fixture.sourceFn().location).toEqual(fixture.locationFn(4));
			expect(
				fixture.session.getSnapshotFn().items.find(({ id }) => id === fixture.sourceItem.id)
					?.itemHoldId,
			).toBeUndefined();
			expect(await readViewFn()).toBeNull();
		} finally {
			await fixture.disposeFn();
		}
	});
	it("requires the exact Item definition, tolerates stationary revision changes, and settles rejected and accepted drops", async () => {
		const fixture = await fixtureFn();
		try {
			expect(await fixture.beginFn(1, 99)).toBe(false);
			expect(fixture.session.getSnapshotFn().items[0].itemHoldId).toBeUndefined();
			expect(await fixture.beginFn(2)).toBe(true);
			const held = fixture.session.getSnapshotFn().items[0].itemHoldId;
			expect(held).toEqual(expect.any(Number));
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
								location: fixture.locationFn(1),
								occupant: null,
							},
						},
						() => true,
					),
				),
			).toMatchObject({
				kind: "move",
			});
			expect(fixture.sourceFn().location).toEqual(fixture.locationFn(1));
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
								location: fixture.locationFn(100),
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
			itemUid: U.tool,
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
						location: fixture.locationFn(3),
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
						location: fixture.locationFn(3),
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
