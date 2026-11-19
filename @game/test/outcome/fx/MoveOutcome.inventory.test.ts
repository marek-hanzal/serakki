import { InteractionTestUids as U } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { InteractionBranchSchema } from "~/item-apply-receive/schema/InteractionBranchSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import { readOutcomeSetsFn } from "~/outcome/fn/readOutcomeSetsFn";
import { readSpaceInstanceIdFn } from "~test/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { z } from "zod";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { config, output, InventoryMoveUids } from "./MoveOutcome.inventory.test/fixture";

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
	async (separateRolls) => {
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
		const home = current.spaces.find(({ uid }) => uid === U.cleared);
		if (home === undefined) throw new Error("Move Inventory fixture lost its home.");
		home.board = [];
		const result = await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const prepared = prepareGameConfigFn(current);
					const engine = yield* createEngineFixtureFx({
						config: prepared,
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome.kind,
					).toBe("ok");
					const homeRow = engine
						.readCheckpointFn()
						.state.spaces.find(
							({ ownerId, creatingDef }) =>
								ownerId === 0 && creatingDef === U.cleared,
						);
					if (homeRow === undefined)
						throw new Error("Move Inventory fixture lost its initialized home.");
					for (const [itemUid, x] of [
						[
							U.source,
							0,
						],
						[
							U.blocker,
							1,
						],
					] as const)
						expect(
							engine.commandFn({
								op: "cheat.spawnItem",
								payload: {
									itemUid,
									origin: {
										space: homeRow.id,
										position: {
											x,
											y: 0,
										},
									},
								},
							}).outcome.kind,
						).toBe("ok");
					const initial = engine.readCheckpointFn();
					const source = initial.state.items.find(({ itemUid }) => itemUid === U.source);
					const portal = initial.state.items.find(({ itemUid }) => itemUid === U.blocker);
					if (source === undefined || portal === undefined)
						throw new Error("Move Inventory fixture lost its participants.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: source.id,
								productionUid: L.walk,
							},
						}).outcome.kind,
					).toBe("ok");
					const reply = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(reply.outcome.kind).toBe("ok");
					const checkpoint = engine.readCheckpointFn();
					const restored = yield* createEngineFixtureFx({
						config: prepared,
						initial: {
							kind: "restore",
							checkpoint,
						},
					});
					expect(restored.readCheckpointFn()).toEqual(checkpoint);
					return {
						source,
						portal,
						state: checkpoint.state,
						transition: {
							state: checkpoint.state,
							events: z
								.object({
									type: z.string(),
								})
								.catchall(z.unknown())
								.array()
								.parse(reply.events),
						},
						hydrated: restored.readCheckpointFn().state,
					};
				}),
			),
		);
		expect(result.transition.state.items).toEqual([]);
		expect(result.hydrated.items).toEqual([]);
		expect(result.transition.state.spaces).toEqual([
			{
				id: result.source.location.space,
				ownerId: 0,
				creatingDef: U.cleared,
				activeDef: U.cleared,
			},
		]);
		expect(result.transition.state.jobs).toEqual([]);

		expect(result.transition.events.some((event) => event.type === "item:spawned")).toBe(false);
	},
);

it("uses live ownership without changing the pinned snapshot for nested outcome conditions", async () => {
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
	const home = current.spaces.find(({ uid }) => uid === U.cleared);
	if (home === undefined) throw new Error("Move Inventory fixture lost its home.");
	home.board = [];
	const result = await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const prepared = prepareGameConfigFn(current);
				const engine = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					engine.commandFn({
						op: "game.start",
						payload: {},
					}).outcome.kind,
				).toBe("ok");
				const homeRow = engine
					.readCheckpointFn()
					.state.spaces.find(
						({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.cleared,
					);
				if (homeRow === undefined)
					throw new Error("Move Inventory fixture lost its initialized home.");
				for (const [itemUid, x] of [
					[
						U.source,
						0,
					],
					[
						U.blocker,
						1,
					],
				] as const)
					expect(
						engine.commandFn({
							op: "cheat.spawnItem",
							payload: {
								itemUid,
								origin: {
									space: homeRow.id,
									position: {
										x,
										y: 0,
									},
								},
							},
						}).outcome.kind,
					).toBe("ok");
				const initial = engine.readCheckpointFn();
				const source = initial.state.items.find(({ itemUid }) => itemUid === U.source);
				const portal = initial.state.items.find(({ itemUid }) => itemUid === U.blocker);
				if (source === undefined || portal === undefined)
					throw new Error("Move Inventory fixture lost its participants.");
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: source.id,
							productionUid: L.walk,
						},
					}).outcome.kind,
				).toBe("ok");
				const reply = engine.commandFn({
					op: "simulation.advance",
					payload: {
						steps: 1,
					},
				});
				expect(reply.outcome.kind).toBe("ok");
				const checkpoint = engine.readCheckpointFn();
				const restored = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(restored.readCheckpointFn()).toEqual(checkpoint);
				return {
					source,
					portal,
					state: checkpoint.state,
					transition: {
						state: checkpoint.state,
						events: z
							.object({
								type: z.string(),
							})
							.catchall(z.unknown())
							.array()
							.parse(reply.events),
					},
					hydrated: restored.readCheckpointFn().state,
				};
			}),
		),
	);
	// The target exists in the new room's ownership snapshot, but not in the
	// outer job's pinned rule snapshot. The absence predicate must keep using that pinned snapshot.
	const inventory = readSpaceInstanceIdFn({
		spaces: result.state.spaces,
		spaceUid: L.room,
		ownerItemId: result.portal.id,
	});
	expect(inventory).toBeDefined();
	expect(result.state.items.find((item) => item.itemUid === U.output)?.location).toMatchObject({
		space: inventory,
	});
	expect(
		result.state.spaces.find(
			(row) => row.ownerId === result.portal.id && row.creatingDef === L.room,
		)?.id,
	).toBe(inventory);
	expect(result.state.items.find((item) => item.id === result.source.id)?.location).toMatchObject(
		{
			space: inventory,
		},
	);
});
