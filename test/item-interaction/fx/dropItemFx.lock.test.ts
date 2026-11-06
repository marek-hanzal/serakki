import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { applyLockOutcomeFx } from "~/outcome/fx/applyLockOutcomeFx";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	count,
	lineFn,
	locationFn,
	lockFn,
	poolFn,
	spawnFn,
	spawnOwnerFx,
} from "~test/production-line/fx/LineSelectionLock.test/fixture";

const dropFx = Effect.fnUntraced(function* (sourceId = "owner", targetId = "partner") {
	const runtime = yield* readRuntimeFx();
	const source = yield* readBoardRuntimeItemByIdFx({
		runtime,
		itemId: sourceId,
	});
	const target = yield* readBoardRuntimeItemByIdFx({
		runtime,
		itemId: targetId,
	});
	return yield* dropItemFx({
		kind: "exact",
		source: {
			itemId: source.id,
			revision: source.revision,
			location: source.location,
		},
		target: {
			kind: "slot",
			location: target.location,
			occupant: {
				itemId: target.id,
				revision: target.revision,
			},
		},
	});
});

describe("interaction Line selection locks", () => {
	it.each([
		"apply",
		"receive",
	] as const)(
		"keeps %s branch locks on the author and evaluates unlock on each current partner",
		(on) => {
			const config = configFn();
			const author = on === "apply" ? config.items.source : config.items.target;
			author.conditions = [
				...config.items.source.conditions,
				{
					uid: "full",
					title: "Full",
					root: {
						type: "group" as const,
						operator: "and" as const,
						uid: "group:full",
						title: "Full",
						not: false,
						children: [
							{
								type: "counter",
								counterUid: "count",
								min: 2,
								minInclusive: true,
								maxInclusive: true,
								not: false,
							},
						],
					},
				},
			];
			author.interactions = [
				{
					uid: "interaction",
					on,
					selector: {
						type: "item",
						itemUid: on === "apply" ? "target" : "source",
					},
					dragged: [
						{
							...lineFn("interaction:a", [
								lockFn("full"),
								count,
							]),
							weight: 1,
						},
					],
					receiver: [
						{
							...lineFn("interaction:b", [
								lockFn("full"),
								count,
							]),
							weight: 1,
						},
					],
				},
			];
			if (on === "receive") {
				delete config.items.source.interactions;
				delete config.items.source.interval;
				delete config.items.source.lifetime;
				delete config.items.source.reactions;
			}
			Effect.runSync(
				Effect.gen(function* () {
					yield* spawnOwnerFx();
					yield* spawnItemFx({
						id: "partner",
						itemUid: "target",
						location: locationFn(4),
					});
					expect((yield* dropFx()).kind).toBe("interaction");
					const ownerId = on === "apply" ? "owner" : "partner";
					const first = yield* readRuntimeFx();
					expect(
						Object.keys(
							first.items.find(({ id }) => id === ownerId)?.lineSelectionLocks ?? {},
						),
					).toHaveLength(2);
					const otherId = "new-partner";
					yield* spawnItemFx({
						id: otherId,
						itemUid: on === "apply" ? "target" : "source",
						location: locationFn(2),
					});
					const sourceId = on === "apply" ? "owner" : otherId;
					const targetId = on === "apply" ? otherId : "partner";
					expect((yield* dropFx(sourceId, targetId)).kind).toBe("interaction");
					expect((yield* dropFx(sourceId, targetId)).kind).toBe("interaction");
					const after = yield* readRuntimeFx();
					const locks = after.items.find(({ id }) => id === ownerId)?.lineSelectionLocks;
					const remaining = readLineSelectionPoolUidFn({
						type: "interaction",
						uid: "interaction",
						branch: on === "apply" ? "target" : "dragged",
					});
					expect(locks).toEqual({
						[remaining]: {
							lineUid: on === "apply" ? "interaction:b" : "interaction:a",
							unlockConditionUid: "full",
						},
					});
					expect(
						after.items.find(({ id }) => id === otherId)?.lineSelectionLocks,
					).toBeUndefined();
					expect(
						after.items.find(({ id }) => id === (on === "apply" ? "partner" : "owner"))
							?.counters?.count.value,
					).toBe(1);
				}).pipe(
					useGameFx({
						config,
					}),
				),
			);
		},
	);

	it.each([
		"new-lock",
		"unlock",
		"typed-unlock",
	])("discards both branches' Outcomes while retaining observed releases (%s)", (mode) => {
		const config = configFn({
			a: [
				lockFn(),
				count,
			],
			b: [
				lockFn(),
				spawnFn("output", 20),
			],
		});
		delete readInteractionLinesFn(config.items.source.interactions![0].dragged)[0].available;
		delete readInteractionLinesFn(config.items.source.interactions![0].receiver)[0].available;
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnItemFx({
					id: "partner",
					itemUid: "target",
					location: locationFn(4),
				});
				if (mode !== "new-lock")
					yield* modifyRuntimeFx((runtime) =>
						Effect.gen(function* () {
							const locked = yield* applyLockOutcomeFx({
								runtime,
								outcome: {
									type: "lock",
									pool: poolFn({
										type: "interaction",
										uid: "interaction",
										branch: "dragged",
									}),
									lineUid: "interaction:a",
									unlockConditionUid: "condition:daytime",
								},
							});
							return [
								undefined,
								locked,
							] as const;
						}),
					);
				const before = yield* readRuntimeFx();
				if (mode === "typed-unlock") {
					const rejected = yield* applyReceiveItemsFx({
						sourceItemId: "owner",
						sourceRevision: before.items[0].revision,
						targetItemId: "partner",
						targetRevision: before.items[1].revision,
					}).pipe(Effect.result);
					expect(rejected).toMatchObject({
						_tag: "Failure",
						failure: {
							_tag: "PlacementUnavailableError",
						},
					});
				} else expect((yield* dropFx()).kind).toBe("reject");
				const after = yield* readRuntimeFx();
				if (mode === "new-lock") expect(after).toBe(before);
				expect(after.items[0].lineSelectionLocks).toBeUndefined();
				expect(after.items[0].counters).toEqual(before.items[0].counters);
				expect(after.items[0].interactionSequence).toBeUndefined();
				expect(after.items[1]).toBe(before.items[1]);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
});
