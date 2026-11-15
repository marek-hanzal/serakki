import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { config, output, setupFx, InventoryMoveUids } from "./MoveOutcome.inventory.test/fixture";
import { assertRuntimeFx } from "~/game-runtime/fx/assertRuntimeFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const L = {
	...InventoryMoveUids,
	absentTarget: 701,
	absentTargetGroup: 702,
} as const;

it.each([
	false,
	true,
])(
	"does not emit into an Inventory born and destroyed during Move contact (separate rolls: %s)",
	(separateRolls) => {
		const current = structuredClone(config);
		const set = readOutcomeSetsFn(current.items[U.target].interactions![0].dragged)[0];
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
				const { source, portal } = yield* setupFx;
				yield* startLineFx({
					ownerItemId: source.id,
					productionUid: L.walk,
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
					source,
					portal,
					transition,
					hydrated,
				};
			}).pipe(
				useGameFx({
					config: current,
				}),
			),
		);
		expect(result.transition.runtime.items).toEqual([]);
		expect(result.hydrated.items).toEqual([]);
		expect(result.transition.runtime.spaces).toEqual([
			{
				id: result.source.location.space,
				ownerId: 0,
				creatingDef: U.cleared,
				activeDef: U.cleared,
			},
		]);
		expect(result.transition.runtime.jobs).toEqual([]);

		expect(result.transition.events.some((event) => event.type === "item:spawned")).toBe(false);
	},
);

it("uses live ownership without changing the pinned snapshot for nested outcome conditions", () => {
	const current = structuredClone(config);

	current.items[U.target].conditions.push({
		uid: L.absentTarget,
		title: "Target not one tile away",
		root: {
			type: "group" as const,
			operator: "and" as const,
			uid: L.absentTargetGroup,
			title: "Target not one tile away",
			children: [
				{
					type: "range",
					min: 1,
					query: {
						selector: {
							type: "item",
							itemUid: U.target,
						},
						distance: "close",
					},
					not: false,
				},
			],
			not: true,
		},
	});
	current.items[U.target].interactions![0].dragged = InteractionBranchSchema.parse(
		tableFn([
			{
				...output,
				available: L.absentTarget,
			},
		]),
	);
	const result = Effect.runSync(
		Effect.gen(function* () {
			const { source, portal } = yield* setupFx;
			yield* startLineFx({
				ownerItemId: source.id,
				productionUid: L.walk,
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const transition = yield* (yield* CommittedTransitionsFx).read;
			yield* assertRuntimeFx({
				runtime: transition.runtime,
			});
			return {
				runtime: transition.runtime,
				source,
				portal,
			};
		}).pipe(
			useGameFx({
				config: current,
			}),
		),
	);
	// The target exists in the new room's ownership snapshot, but not in the
	// outer job's pinned rule snapshot. The absence predicate must keep using that pinned snapshot.
	const inventory = readSpaceInstanceIdFn({
		spaces: result.runtime.spaces,
		spaceUid: L.room,
		ownerItemId: result.portal.id,
	});
	expect(inventory).toBeDefined();
	expect(result.runtime.items.find((item) => item.item.uid === U.output)?.location).toMatchObject(
		{
			space: inventory,
		},
	);
	expect(
		result.runtime.spaces.find(
			(row) => row.ownerId === result.portal.id && row.creatingDef === L.room,
		)?.id,
	).toBe(inventory);
	expect(
		result.runtime.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: inventory,
	});
});
