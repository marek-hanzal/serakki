import { readInteractionLinesFn } from "~/item-apply-receive/fn/readInteractionLinesFn";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { config, output, setupFx } from "./MoveOutcome.inventory.test/fixture";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

it.each([
	false,
	true,
])(
	"does not emit into an Inventory born and destroyed during nested Move (separate rolls: %s)",
	(separateRolls) => {
		const current = structuredClone(config);
		const set = readOutcomeSetsFn(
			readInteractionLinesFn(current.items.target.interactions![0].dragged)[0].outcome!,
		)[0];
		if (set.type !== "roll") throw new Error("Expected ordered transport Rolls.");
		if (separateRolls) {
			const [reset, drop] = readOutcomeRollsFn(set)[0].outcome;
			set.roll = [
				{
					chance: 1,
					outcome: [
						reset,
					],
				},
				{
					chance: 1,
					outcome: [
						drop,
					],
				},
			];
		}
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* setupFx;
				yield* enqueueLineFx({
					ownerItemId: "moving",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "walk",
					}),
				});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const transition = yield* (yield* CommittedTransitionsFx).read;
				yield* assertRuntimeFx({
					runtime: transition.runtime,
				});
				const state = StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: transition.runtime,
							}),
						),
					),
				);
				const hydrated = yield* fromStateFx({
					state,
				});
				return {
					transition,
					hydrated,
				};
			}).pipe(
				useGameFx({
					config: current,
				}),
				Random.withSeed("new-room-destruction"),
			),
		);
		expect(result.transition.runtime.items).toEqual([]);
		expect(result.hydrated.items).toEqual([]);
		expect(result.transition.runtime.spaceUidByInstance).toEqual({
			[readSpaceInstanceIdFn({
				spaceUid: "cleared",
			})]: "cleared",
		});
		expect(result.transition.runtime.jobs).toEqual([]);
		expect(result.transition.runtime.jobQueue).toEqual([]);
		expect(result.transition.events.some((event) => event.type === "item:spawned")).toBe(false);
	},
);

it("uses live ownership without changing the pinned snapshot for nested outcome conditions", () => {
	const current = structuredClone(config);

	current.items.target.conditions.push({
		uid: "condition:target-not-close",
		title: "Target not one tile away",
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid: "ruleset:target-close",
			title: "Target not one tile away",
			children: [
				{
					type: "illumination",
					min: 0,
					max: 0,
					not: false,
				},
				{
					type: "light-color",
					color: "#000000",
					tolerance: 0,
					not: false,
				},
				{
					type: "range",
					min: 1,
					query: {
						selector: {
							type: "item",
							itemUid: "target",
						},
						distance: "close",
					},
					not: false,
				},
			],
			not: true,
		},
	});
	readInteractionLinesFn(current.items.target.interactions![0].dragged)[0].outcome = tableFn([
		{
			...output,
			available: "condition:target-not-close",
		},
	]);
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* setupFx;
			yield* enqueueLineFx({
				ownerItemId: "moving",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "walk",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return transition.runtime;
		}).pipe(
			useGameFx({
				config: current,
			}),
			Random.withSeed("pinned-rules"),
		),
	);
	// The target exists in the new room's ownership snapshot, but not in the
	// outer job's pinned rule snapshot. The absence predicate must keep using that pinned snapshot.
	expect(result.items.find((item) => item.item.uid === "output")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
	expect(result.items.find((item) => item.id === "portal")?.inventories).toEqual({
		room: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
	expect(result.items.find((item) => item.id === "moving")?.location).toMatchObject({
		scope: "board",
		space: readSpaceInstanceIdFn({
			spaceUid: "room",
			ownerItemId: "portal",
		}),
	});
});
