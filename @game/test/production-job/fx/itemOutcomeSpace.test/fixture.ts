import {
	inventoryTestConfigFn,
	inventoryStateFn,
	inventoryCheckpointFn,
	InventoryTestUids as U,
} from "~test/space/support/inventoryTestConfig";
import { Effect } from "effect";
import { ProductionLineSchema } from "~/production/schema/ProductionLineSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";

export const ItemOutcomeSpaceUids = {
	produce: 301,
	atOrigin: 302,
	atOriginGroup: 303,
} as const;
const S = ItemOutcomeSpaceUids;
export const fixtureFn = () => {
	const config = inventoryTestConfigFn();
	config.items[U.warehouse].conditions.push({
		uid: S.atOrigin,
		title: "Warehouse at the physical source",
		root: {
			type: "group",
			operator: "and",
			uid: S.atOriginGroup,
			title: "Warehouse at the physical source",
			not: false,
			children: [
				{
					type: "range",
					min: 1,
					query: {
						distance: "self",
						selector: {
							type: "item",
							itemUid: U.warehouse,
						},
					},
					not: false,
				},
			],
		},
	});
	config.spaces[0]!.width = 3;
	config.items[U.warehouse].production = {
		lines: [
			{
				...ProductionLineSchema.parse({
					runtimeMs: 0,
					uid: S.produce,
					title: "Produce",
					description: "Produce",
					input: [],
					outcome: {
						type: "roll-set",
						sets: [
							{
								type: "roll",
								roll: [
									{
										chance: 100,
										outcome: [
											{
												subject: "item",
												type: "item",
												itemUid: U.upgrade,
												quantity: {
													min: 1,
													max: 1,
												},
											},
											{
												subject: "item",
												type: "item",
												itemUid: U.token,
												destination: {
													type: "space",
													spaceUid: U.room,
												},
												quantity: {
													min: 2,
													max: 2,
												},
											},
										],
									},
								],
							},
						],
					},
				}),
				uid: S.produce,
				runtimeMs: 0,
				ui: "default",
			},
		],
	};
	const state = inventoryStateFn([
		{
			id: 2,
			revision: 3,
			itemUid: U.warehouse,
			x: 0,
		},
	]);
	state.spaces.push({
		id: 4,
		ownerId: 0,
		creatingDef: U.room,
		activeDef: U.room,
	});
	state.items.push(
		{
			id: 5,
			revision: 6,
			itemUid: U.upgrade,
			location: {
				space: 4,
				position: {
					x: 0,
					y: 0,
				},
			},
		},
		{
			id: 7,
			revision: 8,
			itemUid: U.upgrade,
			location: {
				space: 4,
				position: {
					x: 2,
					y: 0,
				},
			},
		},
	);
	return {
		config,
		checkpoint: inventoryCheckpointFn(state),
	};
};

/** Restores the fixture World and starts the output Job without advancing it. */
export const startOutputFx = (
	config: GameConfigSchema.Type,
	checkpoint: CheckpointSchema.Type,
	ownerItemId: number,
) =>
	Effect.gen(function* () {
		const engine = yield* createEngineFixtureFx({
			config: prepareGameConfigFn(config),
			initial: {
				kind: "restore",
				checkpoint,
			},
		});
		engine.resultFn(engine.startLineFn(ownerItemId, S.produce));
		return engine;
	});
/** Completes one output Job in one step and returns the cold State. */
export const runOutputFx = (
	config: GameConfigSchema.Type,
	checkpoint: CheckpointSchema.Type,
	ownerItemId: number,
) =>
	Effect.gen(function* () {
		const engine = yield* startOutputFx(config, checkpoint, ownerItemId);
		engine.resultFn(engine.advanceFn());
		return engine.readCheckpointFn().state;
	});
