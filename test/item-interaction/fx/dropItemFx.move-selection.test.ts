import assert from "node:assert/strict";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import {
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { holdItemMovementFx } from "~/item-interaction/fx/holdItemMovementFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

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

it.each([
	"strict",
	"semantic",
])("retains only a blocked Move's selection through the %s interaction boundary", (boundary) => {
	const config = createInteractionTestConfig({
		withMoves: true,
		board: {
			width: 3,
			height: 1,
		},
		rule: {
			uid: "paid-move",
			on: "apply",
			selector: {
				type: "item",
				itemUid: "target",
			},
			first: "dragged",
			dragged: [
				{
					lineUid: "move-line",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "move-line",
				title: "Paid Move",
				...constantLineConditions,
				input: [
					{
						type: "counter",
						target: {
							type: "self",
						},
						counterUid: "charge",
						cost: 1,
					},
				],
				outcome: [
					{
						weight: 1,
						...constantOutcomeConditions,
						roll: [
							{
								type: "guaranteed",
								outcome: [
									{
										type: "move",
										...constantOutcomeConditions,
									},
									{
										type: "remove",
										...constantOutcomeConditions,
									},
								],
							},
						],
					},
				],
			},
		],
	});
	config.items.source.counters = [
		{
			uid: "charge",
			name: "charge",
			title: "Charge",
			initial: 3,
			min: 0,
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const source = yield* spawnItemFx({
				id: "source",
				itemUid: "source",
				location: locationFn(0),
			});
			yield* spawnItemFx({
				id: "blocker",
				itemUid: "blocker",
				location: locationFn(1),
			});
			const target = yield* spawnItemFx({
				id: "target",
				itemUid: "target",
				location: locationFn(2),
			});
			const reference = {
				itemId: source.id,
				itemUid: source.item.uid,
				location: locationFn(0),
			};
			const hold = yield* holdItemMovementFx(reference);
			assert.ok(hold);
			const transitions = yield* CommittedTransitionsFx;
			const before = yield* transitions.read;
			if (boundary === "strict") {
				const result = yield* Effect.result(
					applyReceiveItemsFx({
						movementHoldId: hold.holdId,
						sourceItemId: source.id,
						sourceRevision: source.revision,
						targetItemId: target.id,
						targetRevision: target.revision,
					}),
				);
				assert.ok(Result.isFailure(result));
				expect(result.failure).toMatchObject({
					_tag: "MoveBlockedError",
					itemId: source.id,
					reason: "no-route",
				});
			} else {
				expect(
					yield* dropItemFx({
						kind: "semantic",
						source: reference,
						movementHoldId: hold.holdId,
						target: {
							kind: "slot",
							location: locationFn(2),
							occupant: {
								itemId: target.id,
								itemUid: target.item.uid,
							},
						},
					}),
				).toEqual({
					kind: "reject",
					reason: "blocked",
					itemId: source.id,
					targetItemId: target.id,
				});
			}
			const after = yield* transitions.read;
			const retained = yield* readBoardRuntimeItemByIdFx({
				itemId: source.id,
				runtime: after.runtime,
			});
			expect(after.sequence).toBe(before.sequence + 1);
			expect(after.previousRuntime).toBe(before.runtime);
			expect(after.events).toEqual([]);
			expect(retained.revision).not.toBe(source.revision);
			// The original held snapshot owns rollback, not the released/payment draft.
			expect(after.runtime).toEqual({
				...before.runtime,
				items: before.runtime.items.map((item) =>
					item.id === source.id
						? {
								...item,
								revision: retained.revision,
								selectedMoveUid: "wander",
							}
						: item,
				),
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
