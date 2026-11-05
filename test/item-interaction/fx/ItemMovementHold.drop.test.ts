import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";
import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { releaseItemMovementFx } from "~/item-interaction/fx/releaseItemMovementFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { locationFn, configFn, acquireFx } from "./ItemMovementHold.test/fixture";

describe("held item drop", () => {
	it.each([
		"move",
		"swap",
		"interaction",
	] as const)("releases the hold in the successful %s drop candidate", (kind) => {
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "held",
					itemUid: "source",
					location: locationFn(0),
				});
				const target =
					kind === "move"
						? null
						: yield* spawnItemFx({
								id: "receiver",
								itemUid: kind === "interaction" ? "target" : "blocker",
								location: locationFn(3),
							});
				const hold = yield* acquireFx(source.id, 0);
				const result = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					movementHoldId: hold.holdId,
					target: {
						kind: "slot",
						location: locationFn(3),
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
						?.movementHoldId,
				).toBe(hold.holdId);
				expect(
					transition.runtime.items.every((item) => item.movementHoldId === undefined),
				).toBe(true);
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});

	it("releases before a use-drop's nested Move runs", () => {
		const config = createInteractionTestConfig({
			lines: [
				{
					uid: "interaction-line:50c5ff215b8b77397c186fc3:dragged",
					title: "dragged Apply/Receive",
					enable: "condition:always",
					disable: "condition:never",
					input: [],
					outcome: OutcomeTableSchema.parse({
						type: "roll-set",
						sets: {
							type: "roll-set",
							sets: [
								{
									type: "roll",
									weight: 1,
									...constantOutcomeConditions,
									roll: [
										{
											chance: 1,
											outcome: [
												{
													type: "move",
													...constantOutcomeConditions,
												},
											],
										},
									],
								},
							],
						}.sets.map((set) => ({
							...set,
							roll: [
								...set.roll,
							],
						})),
					}),
				},
			],
			board: {
				width: 4,
				height: 1,
			},
			rule: {
				uid: "interaction:50c5ff215b8b77397c186fc3",
				on: "apply" as const,
				selector: {
					type: "item",
					itemUid: "target",
				},
				dragged: [
					{
						lineUid: "interaction-line:50c5ff215b8b77397c186fc3:dragged",
						weight: 1,
					},
				],
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "held",
					itemUid: "source",
					location: locationFn(0),
				});
				const target = yield* spawnItemFx({
					id: "receiver",
					itemUid: "target",
					location: locationFn(3),
				});
				const hold = yield* acquireFx(source.id, 0);
				yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					movementHoldId: hold.holdId,
					target: {
						kind: "slot",
						location: target.location,
						occupant: {
							itemId: target.id,
							revision: target.revision,
						},
					},
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				expect(
					transition.runtime.items.find((item) => item.id === source.id)?.location,
				).toEqual(locationFn(1));
				expect(transition.events).toContainEqual(
					expect.objectContaining({
						type: "item:moved",
						itemId: source.id,
					}),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	});

	it("rejects stale drop ownership and ignores late cleanup of a successor hold", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const source = yield* spawnItemFx({
					id: "held",
					itemUid: "source",
					location: locationFn(0),
				});
				const first = yield* acquireFx(source.id, 0);
				yield* releaseItemMovementFx(first);
				const second = yield* acquireFx(source.id, 0);
				yield* releaseItemMovementFx(first);
				const result = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: source.id,
						revision: source.revision,
						location: source.location,
					},
					movementHoldId: first.holdId,
					target: {
						kind: "slot",
						location: locationFn(1),
						occupant: null,
					},
				});
				expect(result).toMatchObject({
					kind: "reject",
					reason: "stale-source",
				});
				expect((yield* (yield* RuntimeFx).read).items[0]).toMatchObject({
					location: source.location,
					revision: source.revision,
					movementHoldId: second.holdId,
				});
			}).pipe(
				useGameFx({
					config: configFn(),
				}),
			),
		);
	});
});
