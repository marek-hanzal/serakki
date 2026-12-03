import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
// long-file: 451 lines; one interaction-settlement suite: fatal retirement, cross-Space resolution and exact drop settlement each need their complete gesture sequence.
import { timeConditions } from "~test/condition/support/timeConditions";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { fixtureFx } from "~test/engine-worker/fx/createEngineWorkerExecutionFx.interaction.test/fixture";

it("retires an active gesture after fatal gameplay admission closes without blocking disposal", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* fixtureFx();
				expect(yield* f.beginFx(1)).toBe(true);
				f.execution.freezeFn("presentation", new Error("Retire the gesture"));
				yield* f.execution.quiesceFx;
				expect(yield* f.viewFx).toBeNull();
				expect((yield* f.inspectFx).state.items[0]?.itemHoldId).toBeUndefined();
				const sequence = f.execution.readSnapshotFn().sequence;
				yield* f.execution.closeFx("discard");
				yield* f.execution.closeFx("discard");
				expect(f.execution.readSnapshotFn().sequence).toBe(sequence);
			}),
		),
	);
});
it("resolves candidates and direct intent in the source Space independently of the displayed Board", async () => {
	const base = createJobTestConfig();
	const config = GameConfigSchema.parse({
		...base,
		start: {
			...base.start,
			currentSpaceUid: U.remote,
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
			14: {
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
	});
	const home = config.spaces.find(({ uid }) => uid === U.home),
		remote = config.spaces.find(({ uid }) => uid === U.remote);
	if (home === undefined || remote === undefined)
		throw new Error("Worker interaction fixture lost its Boards.");
	home.board = [
		{
			itemUid: U.tool,
			x: 1,
			y: 0,
		},
		{
			itemUid: U.forge,
			x: 2,
			y: 0,
		},
		{
			itemUid: 14,
			x: 3,
			y: 0,
		},
	];
	remote.board = [
		{
			itemUid: U.tool,
			x: 0,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* fixtureFx(
					withTestSpaceEntrancesFn(config, [
						U.home,
						U.initial,
					]),
					true,
				);
				const tool = f.initial.state.items.find(
					({ itemUid, location }) =>
						itemUid === U.tool && location.space === f.sourceItem.location.space,
				);
				const target = f.initial.state.items.find(({ itemUid }) => itemUid === U.forge),
					unmatched = f.initial.state.items.find(({ itemUid }) => itemUid === 14);
				const remote = f.initial.state.spaces.find(
						({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
					),
					viewed = f.initial.state.spaces.find(
						({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.initial,
					);
				if (
					// biome-ignore lint/plugin/review-long-condition: Every independently selected Item and Space is required for this gesture; one guard keeps all candidate narrowing before the assertions.
					tool === undefined ||
					target === undefined ||
					unmatched === undefined ||
					remote === undefined ||
					viewed === undefined
				)
					throw new Error("Worker interaction fixture lost its candidates.");
				expect(yield* f.beginFx(1)).toBe(true);
				const hold = (yield* f.inspectFx).state.items.find(
					({ id }) => id === f.sourceItem.id,
				)?.itemHoldId;
				expect(hold).toEqual(expect.any(Number));
				yield* f.commandFx({
					op: "space.select",
					payload: {
						space: viewed.id,
					},
				});
				f.execution.setInteractionTargetFn({
					interactionId: 1,
					targetRevision: 1,
					target: {
						kind: "slot",
						location: target.location,
						occupant: {
							itemId: target.id,
							itemUid: target.itemUid,
						},
					},
				});
				expect(yield* f.viewFx).toStrictEqual({
					state: "active",
					interactionId: 1,
					sourceItemId: f.sourceItem.id,
					targetRevision: 1,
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
				yield* f.commandFx({
					op: "item.relocate",
					payload: {
						itemId: tool.id,
						location: f.locationFn(1, remote.id),
					},
				});
				expect(yield* f.viewFx).toMatchObject({
					state: "active",
					assistance: {
						enabled: true,
						candidateItemIds: [
							target.id,
						],
					},
				});
				yield* f.cancelFx(1);
				expect(
					yield* f.beginFx(2, {
						itemId: target.id,
						itemUid: target.itemUid,
						location: target.location,
					}),
				).toBe(true);
				expect(yield* f.viewFx).toMatchObject({
					state: "active",
					sourceItemId: target.id,
					assistance: {
						enabled: true,
						candidateItemIds: [
							f.sourceItem.id,
							unmatched.id,
						],
					},
				});
				yield* f.cancelFx(2);
				expect(
					yield* f.executeFx({
						kind: "semantic",
						origin: {
							kind: "tool",
						},
						source: yield* f.sourceFx,
						target: {
							kind: "slot",
							location: f.locationFn(4),
							occupant: null,
						},
					}),
				).toMatchObject({
					kind: "move",
				});
				expect((yield* f.sourceFx).location).toEqual(f.locationFn(4));
				expect(
					(yield* f.inspectFx).state.items.find(({ id }) => id === f.sourceItem.id)
						?.itemHoldId,
				).toBeUndefined();
				expect(yield* f.viewFx).toBeNull();
			}),
		),
	);
});
it("requires the exact Item definition, tolerates stationary revision changes, and settles rejected and accepted drops", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* fixtureFx(),
					source = yield* f.sourceFx;
				expect(
					yield* f.beginFx(1, {
						...source,
						itemUid: 99,
					}),
				).toBe(false);
				expect((yield* f.inspectFx).state.items[0]?.itemHoldId).toBeUndefined();
				const revision = f.sourceItem.revision;
				yield* f.commandFx({
					op: "item.relocate",
					payload: {
						itemId: source.itemId,
						location: source.location,
					},
				});
				expect(
					(yield* f.inspectFx).state.items.find(({ id }) => id === source.itemId)
						?.revision,
				).not.toBe(revision);
				expect(yield* f.beginFx(2, source)).toBe(true);
				expect((yield* f.inspectFx).state.items[0]?.itemHoldId).toEqual(expect.any(Number));
				expect(
					yield* f.executeFx({
						kind: "active",
						interactionId: 2,
						target: {
							kind: "slot",
							location: f.locationFn(1),
							occupant: null,
						},
					}),
				).toMatchObject({
					kind: "move",
				});
				expect((yield* f.sourceFx).location).toEqual(f.locationFn(1));
				expect((yield* f.inspectFx).state.items[0]?.itemHoldId).toBeUndefined();
				const sequence = f.execution.readSnapshotFn().sequence;
				yield* f.cancelFx(2);
				expect(f.execution.readSnapshotFn().sequence).toBe(sequence);
				expect(yield* f.beginFx(3)).toBe(true);
				expect(
					yield* f.executeFx({
						kind: "active",
						interactionId: 3,
						target: {
							kind: "slot",
							location: f.locationFn(100),
							occupant: null,
						},
					}),
				).toMatchObject({
					kind: "reject",
					reason: "invalid-target",
				});
				expect((yield* f.inspectFx).state.items[0]?.itemHoldId).toBeUndefined();
				for (let y = 0; y < 2; y++)
					for (let x = 0; x < 5; x++)
						if (x !== 1 || y !== 0)
							yield* f.commandFx({
								op: "item.spawn",
								payload: {
									itemUid: U.tool,
									origin: {
										space: source.location.space,
										position: {
											x,
											y,
										},
									},
								},
							});
				const full = yield* f.inspectFx;
				expect(full.state.items).toHaveLength(10);
				expect(yield* f.beginFx(4)).toBe(true);
				const held = yield* f.inspectFx;
				expect(held.state.items).toHaveLength(10);
				expect(held.state.items.map(({ location }) => location)).toEqual(
					full.state.items.map(({ location }) => location),
				);
				expect(
					(yield* f.execution.readProjectionFx(null))?.view.board?.actors,
				).toHaveLength(10);
				yield* f.cancelFx(4);
				expect(
					(yield* f.inspectFx).state.items.find(({ id }) => id === source.itemId)
						?.itemHoldId,
				).toBeUndefined();
				expect(f.execution.readSnapshotFn().fatal).toBeNull();
			}),
		),
	);
});
it.each([
	"source-moved",
	"source-unavailable",
] as const)(
	"rejects a stale source intent (%s), ignores retired messages, and closes the successor hold exactly once",
	async (reason) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const f = yield* fixtureFx(),
						stale = yield* f.sourceFx;
					if (reason === "source-moved") {
						yield* f.commandFx({
							op: "item.relocate",
							payload: {
								itemId: stale.itemId,
								location: f.locationFn(2),
							},
						});
						expect(yield* f.beginFx(1, stale)).toBe(false);
					} else {
						expect(yield* f.beginFx(1)).toBe(true);
						yield* f.commandFx({
							op: "space.reset",
							payload: {
								space: stale.location.space,
								spaceUid: U.home,
							},
						});
						expect(yield* f.viewFx).toStrictEqual({
							interactionId: 1,
							state: "invalidated",
							reason: "source-unavailable",
						});
						expect((yield* f.sourceFx).itemId).not.toBe(stale.itemId);
						yield* f.cancelFx(1);
					}
					expect(yield* f.beginFx(2)).toBe(true);
					const source = yield* f.sourceFx,
						hold = (yield* f.inspectFx).state.items.find(
							({ id }) => id === source.itemId,
						)?.itemHoldId;
					expect(hold).toEqual(expect.any(Number));
					yield* f.cancelFx(1);
					const target = {
						kind: "slot" as const,
						location: f.locationFn(3),
						occupant: null,
					};
					f.execution.setInteractionTargetFn({
						interactionId: 2,
						targetRevision: 3,
						target,
					});
					f.execution.setInteractionTargetFn({
						interactionId: 2,
						targetRevision: 2,
						target: null,
					});
					expect(yield* f.viewFx).toMatchObject({
						interactionId: 2,
						targetRevision: 3,
						preview: {
							kind: "move",
						},
					});
					f.execution.setInteractionTargetFn({
						interactionId: 2,
						targetRevision: 4,
						target: null,
					});
					f.execution.setInteractionTargetFn({
						interactionId: 2,
						targetRevision: 3,
						target,
					});
					expect(yield* f.viewFx).toMatchObject({
						targetRevision: 4,
						preview: null,
					});
					expect(
						(yield* f.inspectFx).state.items.find(({ id }) => id === source.itemId)
							?.itemHoldId,
					).toBe(hold);
					const before = f.execution.readSnapshotFn().sequence;
					yield* f.cancelFx(2);
					yield* f.cancelFx(2);
					expect(f.execution.readSnapshotFn().sequence).toBe(before + 1);
					expect(
						(yield* f.inspectFx).state.items.find(({ id }) => id === source.itemId)
							?.itemHoldId,
					).toBeUndefined();
					yield* f.execution.closeFx("discard");
					yield* f.execution.closeFx("discard");
					expect(f.execution.readSnapshotFn().sequence).toBe(before + 1);
				}),
			),
		);
	},
);
