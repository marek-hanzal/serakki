import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { readLineSelectionPoolUidFn } from "~/production-line/fn/readLineSelectionPoolUidFn";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	count,
	lineFn,
	locationFn,
	lockFn,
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
					ruleSets: [
						{
							uid: "group:full",
							title: "Full",
							not: false,
							rules: [
								{
									type: "counter",
									target: {
										type: "self",
									},
									counterUid: "count",
									min: 2,
									minInclusive: true,
									maxInclusive: true,
									not: false,
								},
							],
						},
					],
				},
			];
			author.lines = [
				lineFn("a", [
					lockFn("full"),
					count,
				]),
				lineFn("b", [
					lockFn("full"),
					count,
				]),
			];
			author.interactions = [
				{
					uid: "interaction",
					on,
					selector: {
						type: "item",
						itemUid: on === "apply" ? "target" : "source",
					},
					first: "dragged",
					dragged: [
						{
							lineUid: "a",
							weight: 1,
						},
					],
					receiver: [
						{
							lineUid: "b",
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
				config.items.source.lines = [];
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
							lineUid: on === "apply" ? "b" : "a",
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

	it("discards the first branch's new locks and Counters when the second branch blocks", () => {
		const config = configFn();
		config.items.source.lines = [
			lineFn("a", [
				lockFn(),
				count,
			]),
			lineFn("b", [
				lockFn(),
				spawnFn("output", 20),
			]),
		];
		Effect.runSync(
			Effect.gen(function* () {
				yield* spawnOwnerFx();
				yield* spawnItemFx({
					id: "partner",
					itemUid: "target",
					location: locationFn(4),
				});
				const before = yield* readRuntimeFx();
				expect((yield* dropFx()).kind).toBe("reject");
				expect(yield* readRuntimeFx()).toBe(before);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});
});
