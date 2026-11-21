import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import {
	configFn,
	InventoryMoveUids as L,
	output,
	reset,
	selfDrop,
	walkFx,
} from "./MoveOutcome.inventory.test/fixture";

const absentTarget = 701;

it.effect.each([
	false,
	true,
])(
	"does not emit into an Inventory born and destroyed during Move contact (separate rolls: %s)",
	(separateRolls) =>
		Effect.gen(function* () {
			const result = yield* walkFx(
				separateRolls
					? configFn({
							type: "roll",
							roll: [
								{
									chance: 100,
									outcome: [
										reset,
									],
								},
								{
									chance: 100,
									outcome: [
										output,
									],
								},
								{
									chance: 100,
									outcome: [
										selfDrop,
									],
								},
							],
						})
					: configFn(),
			);
			expect(result.hydrated).toEqual(result.checkpoint);
			expect(result.state.items).toEqual([]);
			expect(result.state.spaces).toEqual([
				{
					id: result.source.location.space,
					ownerId: 0,
					creatingDef: L.cleared,
					activeDef: L.cleared,
				},
			]);
			expect(result.state.jobs).toEqual([]);
			expect(result.events.some((event) => event.type === "item:spawned")).toBe(false);
		}),
);

it.effect(
	"uses live ownership without changing the pinned snapshot for nested outcome conditions",
	() =>
		Effect.gen(function* () {
			const result = yield* walkFx(
				configFn(
					tableFn([
						{
							...output,
							available: absentTarget,
						},
					]),
					[
						{
							uid: absentTarget,
							title: "Target not one tile away",
							root: {
								type: "group",
								operator: "and",
								uid: absentTarget + 1,
								title: "Target not one tile away",
								children: [
									{
										type: "range",
										min: 1,
										query: {
											selector: {
												type: "item",
												itemUid: L.target,
											},
											distance: "close",
										},
										not: false,
									},
								],
								not: true,
							},
						},
					],
				),
			);
			expect(result.hydrated).toEqual(result.checkpoint);
			// The target exists in the new room's ownership snapshot, but not in the outer job's
			// pinned rule snapshot. The absence predicate must keep using that pinned snapshot.
			const inventory = result.state.spaces.find(
				(row) => row.ownerId === result.portal.id && row.creatingDef === L.room,
			)?.id;
			expect(inventory).toBeDefined();
			expect(
				result.state.items.find((item) => item.itemUid === L.output)?.location.space,
			).toBe(inventory);
			expect(
				result.state.items.find((item) => item.id === result.source.id)?.location.space,
			).toBe(inventory);
		}),
);
