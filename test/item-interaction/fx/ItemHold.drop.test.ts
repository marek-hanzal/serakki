import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { releaseItemHoldFx } from "~/item-interaction/fx/releaseItemHoldFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { locationFn, configFn, acquireFx } from "./ItemHold.test/fixture";

describe("held item drop", () => {
	it.each([
		"move",
		"swap",
		"interaction",
	] as const)("releases the hold in the successful %s drop candidate", (kind) => {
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
				const target =
					kind === "move"
						? null
						: yield* spawnItemFx({
								itemUid: kind === "interaction" ? U.target : U.blocker,
								spaceUid: U.home,
								position: {
									x: 3,
									y: 0,
								},
							});
				const hold = yield* acquireFx(source.id, 0);
				expect(
					yield* dropItemFx({
						kind: "semantic",
						source: {
							itemId: source.id,
							itemUid: source.item.uid,
							location: source.location,
						},
						target: {
							kind: "slot",
							location: locationFn(2, source.location.space),
							occupant: null,
						},
					}),
				).toMatchObject({
					kind: "reject",
					reason: "blocked",
				});
				const result = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					itemHoldId: hold.holdId,
					target: {
						kind: "slot",
						location: locationFn(3, source.location.space),
						occupant:
							target === null
								? null
								: {
										itemId: target.id,
										revision: target.revision,
									},
					},
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				expect(result.kind).toBe(kind);
				expect(
					transition.previousRuntime?.items.find((item) => item.id === source.id)
						?.itemHoldId,
				).toBe(hold.holdId);
				expect(
					transition.runtime.items.every((item) => item.itemHoldId === undefined),
				).toBe(true);
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});

	it("rejects stale drop ownership and ignores late cleanup of a successor hold", () => {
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
				const first = yield* acquireFx(source.id, 0);
				yield* releaseItemHoldFx(first);
				const second = yield* acquireFx(source.id, 0);
				yield* releaseItemHoldFx(first);
				expect(
					yield* dropItemFx({
						kind: "semantic",
						source: {
							itemId: source.id,
							itemUid: source.item.uid,
							location: source.location,
						},
						target: {
							kind: "slot",
							location: locationFn(2, source.location.space),
							occupant: null,
						},
					}),
				).toMatchObject({
					kind: "reject",
					reason: "blocked",
				});
				const result = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					itemHoldId: first.holdId,
					target: {
						kind: "slot",
						location: locationFn(1, source.location.space),
						occupant: null,
					},
				});
				expect(result).toMatchObject({
					kind: "reject",
					reason: "stale-source",
				});
				expect(
					yield* readDropItemPreviewFx({
						kind: "semantic",
						source: {
							itemId: source.id,
							itemUid: source.item.uid,
							location: source.location,
						},
						itemHoldId: first.holdId,
						target: {
							kind: "slot",
							location: locationFn(1, source.location.space),
							occupant: null,
						},
					}),
				).toEqual({
					kind: "reject",
				});
				expect((yield* (yield* RuntimeFx).read).items[0]).toMatchObject({
					location: source.location,
					revision: source.revision,
					itemHoldId: second.holdId,
				});
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});
});
