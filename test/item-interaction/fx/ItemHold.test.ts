import { HoldTestUids as H } from "./ItemHold.test/fixture";
import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { readGameDetailViewFx } from "~/game-view/fx/readGameDetailViewFx";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import { holdItemFx } from "~/item-interaction/fx/holdItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { readSavableCheckpointFn } from "~/game-persistence/fn/readSavableCheckpointFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { releaseItemHoldFx } from "~/item-interaction/fx/releaseItemHoldFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { resolveLineStartFx } from "~/production-job/fx/resolveLineStartFx";
import { evaluateConditionGateFx } from "~/condition/fx/evaluateConditionGateFx";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";

import { spawnItemFx } from "~test/support/spawnItemFx";
import { commitInteractionFx } from "~test/item-apply-receive/support/commitInteractionFx";
import { useGameFx } from "~test/support/useGameFx";
import { moveFx, configFn, acquireFx } from "./ItemHold.test/fixture";

describe("player Item hold", () => {
	it("credits paid work and consumes Interval pulses without executing held actions or catching up", () => {
		const config = configFn();
		config.counters = [
			{
				uid: H.charge,
				title: "Charge",
			},
		];
		config.items[U.source].ui = "production";
		config.items[U.source].counters = [
			{
				uid: H.charge,
				initial: 0,
				max: 100,
			},
		];
		config.items[U.source].interval = [
			{
				uid: H.pulse,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: H.charge,
						delta: 1,
					},
				],
			},
		];
		config.items[U.source].production = {
			lines: [
				{
					uid: H.work,
					title: "Work",
					ui: "default",
					runtimeMs: 100,
					input: [],
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "item",
								subject: "item",
								itemUid: U.output,
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
							},
						],
					},
				},
			],
		};
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				yield* startLineFx({
					ownerItemId: source.id,
					productionUid: H.work,
				});
				const hold = yield* acquireFx(source.id, 0);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const held = yield* (yield* RuntimeFx).read;
				expect(held.items[0]).toMatchObject({
					location: source.location,
					itemHoldId: hold.holdId,
					counters: {
						[H.charge]: {
							max: 100,
							value: 0,
						},
					},
					schedule: {
						[H.pulse]: {
							remainingMs: 100,
						},
					},
				});
				expect(held.items.some((item) => item.item.uid === U.output)).toBe(false);
				expect(held.jobs).toMatchObject([
					{
						remainingMs: 0,
					},
				]);
				const detail = yield* readGameDetailViewFx({
					watchId: 1,
					subject: {
						kind: "instance",
						itemId: source.id,
					},
					runtime: held,
				});
				expect(detail?.lines[0]).toMatchObject({
					enabled: false,
					playReady: false,
					controls: {
						canCancel: false,
					},
					work: {
						status: "awaiting-outcome",
					},
				});
				yield* releaseItemHoldFx(hold);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const released = yield* (yield* RuntimeFx).read;
				expect(released.jobs).toEqual([]);
				const nextHold = yield* acquireFx(source.id, 0);
				const idle = yield* readGameDetailViewFx({
					watchId: 1,
					subject: {
						kind: "instance",
						itemId: source.id,
					},
					runtime: yield* (yield* RuntimeFx).read,
				});
				expect(idle?.lines[0]).toMatchObject({
					enabled: false,
					playReady: false,
					controls: {
						canCancel: false,
					},
				});
				yield* releaseItemHoldFx(nextHold);
				expect(released.items.filter((item) => item.item.uid === U.output)).toHaveLength(1);
				expect(
					released.items.find(({ id }) => id === source.id)?.counters?.[H.charge]?.value,
				).toBe(1);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("keeps held targets as obstacles, rejects both interaction participants and restores availability after release", () => {
		const config = configFn();
		config.counters = [
			{
				uid: H.charge,
				title: "Charge",
			},
		];
		for (const space of config.spaces)
			Object.assign(space, {
				width: 2,
				height: 1,
			});
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const hold = yield* acquireFx(target.id, 1);
				const before = yield* (yield* CommittedTransitionsFx).read;
				expect(yield* moveFx(source.id).pipe(Effect.flip)).toMatchObject({
					_tag: "MoveBlockedError",
					reason: "no-route",
				});
				for (const [incoming, receiver] of [
					[
						source,
						target,
					],
					[
						target,
						source,
					],
				]) {
					expect(
						yield* commitInteractionFx(incoming.id, receiver.id).pipe(Effect.flip),
					).toMatchObject({
						_tag: "ItemHeldError",
						itemId: target.id,
					});
				}
				expect(yield* (yield* CommittedTransitionsFx).read).toBe(before);
				yield* releaseItemHoldFx(hold);
				yield* moveFx(source.id);
				const released = yield* (yield* RuntimeFx).read;
				expect(released.items.map((item) => item.item.uid)).toEqual([
					U.result,
				]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("blocks a chosen held mutation atomically but lets Space lifetime destroy the identity", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const hold = yield* acquireFx(target.id, 1);
				const runtime = yield* (yield* RuntimeFx).read;
				const mutations: readonly ResolvedOutcome[] = [
					{
						type: "remove",
						ownerItemId: target.id,
					},
					{
						type: "replace",
						ownerItemId: target.id,
						itemUid: U.result,
					},
					{
						type: "self-drop",
						ownerItemId: target.id,
						placement: "drop",
					},
					{
						type: "inventory",
						ownerItemId: target.id,
						spaceUid: U.room9,
					},
					{
						type: "counter",
						itemId: target.id,
						itemUid: target.item.uid,
						counterUid: H.charge,
						delta: 1,
					},
				];
				for (const mutation of mutations) {
					const applied = yield* applyOutcomeTableFx({
						runtime,
						outcome: {
							origin: target.location,
							placementOrigin: target.location,
							outcome: [
								{
									type: "time",
									time: 123,
								},
								mutation,
							],
						},
					});
					expect(applied).toMatchObject({
						type: "block",
						error: {
							_tag: "ItemHeldError",
						},
					});
				}
				expect(yield* (yield* RuntimeFx).read).toBe(runtime);
				yield* resetSpaceFx({
					space: target.location.space,
					spaceUid: U.home,
				});
				yield* releaseItemHoldFx(hold);
				expect((yield* (yield* RuntimeFx).read).items).toEqual([]);
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});

	it("preserves Range and Pattern witnesses while excluding held material from readiness and payment", () => {
		const config = configFn();
		config.counters = [
			{
				uid: H.charge,
				title: "Charge",
			},
		];
		config.items[U.source].conditions = [
			{
				uid: H.presence,
				title: "Presence",
				root: {
					type: "group",
					uid: H.both,
					title: "Both",
					operator: "and",
					children: [
						{
							type: "range",
							not: false,
							query: {
								selector: {
									type: "item",
									itemUid: U.target,
								},
								distance: "spaces",
							},
							min: 1,
							max: 1,
						},
						{
							type: "pattern",
							not: false,
							cells: [
								{
									dx: 1,
									dy: 0,
									expect: {
										type: "item",
										itemUid: U.target,
									},
								},
							],
						},
					],
				},
			},
		];
		config.items[U.source].production = {
			lines: [
				{
					uid: H.consume,
					title: "Consume",
					ui: "default",
					runtimeMs: 100,
					input: [
						{
							type: "materials",
							query: {
								selector: {
									type: "item",
									itemUid: U.target,
								},
								distance: "any",
							},
							quantity: 1,
						},
					],
					outcome: {
						type: "sequence",
						outcome: [],
					},
				},
			],
		};
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				const hold = yield* acquireFx(target.id, 1);
				const runtime = yield* (yield* RuntimeFx).read;
				expect(
					(yield* evaluateConditionGateFx({
						definitions: source.item,
						conditionUid: H.presence,
						origin: source.location,
						runtime,
						subjectItemId: source.id,
					})).active,
				).toBe(true);
				expect(
					(yield* resolveLineStartFx({
						ownerItemId: source.id,
						productionUid: H.consume,
						runtime,
					})).ready,
				).toBe(false);
				expect(
					yield* startLineFx({
						ownerItemId: source.id,
						productionUid: H.consume,
					}).pipe(Effect.flip),
				).toMatchObject({
					_tag: "LineRunUnavailableError",
				});
				expect(yield* (yield* RuntimeFx).read).toBe(runtime);
				yield* releaseItemHoldFx(hold);
				yield* startLineFx({
					ownerItemId: source.id,
					productionUid: H.consume,
				});
				expect(
					(yield* (yield* RuntimeFx).read).items.some(({ id }) => id === target.id),
				).toBe(false);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("keeps owned room work independent and lets ancestor cleanup retire a held descendant", () => {
		const config = configFn();
		config.counters = [
			{
				uid: H.charge,
				title: "Charge",
			},
		];
		config.items[U.target].counters = [
			{
				uid: H.charge,
				initial: 0,
				max: 10,
			},
		];
		config.items[U.target].interval = [
			{
				uid: H.pulse,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					{
						type: "counter",
						counterUid: H.charge,
						delta: 1,
					},
				],
			},
		];
		Effect.runSync(
			Effect.gen(function* () {
				const ancestor = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const space = yield* modifyRuntimeFx((runtime) =>
					Effect.gen(function* () {
						const room = yield* resolveSpaceInstanceFx({
							runtime,
							ownerItemId: ancestor.id,
							spaceUid: U.room9,
						});
						if (room === undefined) throw new Error("Expected owned room");
						return [
							room.space,
							{
								...room.runtime,
								currentSpace: room.space,
							},
						] as const;
					}),
				);
				const child = yield* spawnItemFx({
					itemUid: U.target,
					spaceUid: U.room9,
					ownerItemId: ancestor.id,
					position: {
						x: 1,
						y: 0,
					},
				});
				const ancestorHold = yield* acquireFx(ancestor.id, 0);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const advanced = yield* (yield* RuntimeFx).read;
				expect(
					advanced.items.find(({ id }) => id === child.id)?.counters?.[H.charge]?.value,
				).toBe(1);
				yield* releaseItemHoldFx(ancestorHold);
				const childHold = yield* holdItemFx({
					itemId: child.id,
					itemUid: child.item.uid,
					location: child.location,
				});
				if (childHold === null) throw new Error("Expected child hold");
				yield* modifyRuntimeFx((runtime) =>
					forceRemoveRuntimeItemFx({
						runtime,
						item: runtime.items.find(({ id }) => id === ancestor.id)!,
						origin: ancestor.location,
					}).pipe(
						Effect.map(
							(removed) =>
								[
									undefined,
									removed.runtime,
									removed.facts,
								] as const,
						),
					),
				);
				yield* releaseItemHoldFx(childHold);
				const removed = yield* (yield* RuntimeFx).read;
				expect(removed.items).toEqual([]);
				expect(removed.spaces.some((row) => row.id === space)).toBe(false);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("never restores a pointer hold from a save", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const hold = yield* acquireFx(source.id, 0);
				const checkpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
				expect(checkpoint.state.items[0]?.itemHoldId).toBe(hold.holdId);
				const { state } = readSavableCheckpointFn(checkpoint);
				expect(state.items[0]).not.toHaveProperty("itemHoldId");
				expect(
					(yield* fromStateFx({
						state,
					})).items[0]?.itemHoldId,
				).toBeUndefined();
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});
});
