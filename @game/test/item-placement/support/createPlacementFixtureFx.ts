import assert from "node:assert/strict";
import { Effect } from "effect";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { PlacementTestUids as U, placementTestConfig } from "./placementTestConfig";

export namespace createPlacementFixtureFx {
	export interface Props {
		readonly config?: GameConfigSchema.Type;
		readonly outcome?: readonly OutcomeSchema.Type[];
		readonly checkpoint?: CheckpointSchema.Type;
	}
}

/** Authored Intervals execute placement through one ordinary atomic C++ Tick. */
export const createPlacementFixtureFx = Effect.fn("createPlacementFixtureFx")(function* ({
	config: authored = placementTestConfig,
	outcome,
	checkpoint,
}: createPlacementFixtureFx.Props = {}) {
	const config = GameConfigSchema.parse(authored);
	if (outcome !== undefined) {
		const owner = config.items[U.origin];
		assert.ok(owner);
		owner.interval = [
			{
				uid: 900001,
				intervalMs: 100,
				type: "sequence",
				outcome: [
					...outcome,
				],
			},
		];
	}
	const fixture = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
		...(checkpoint === undefined
			? {}
			: {
					initial: {
						kind: "restore" as const,
						checkpoint,
					},
				}),
	});
	if (checkpoint === undefined)
		assert.equal(
			fixture.commandFn({
				op: "game.start",
				payload: {},
			}).outcome.kind,
			"ok",
		);
	yield* Effect.addFinalizer(() =>
		Effect.sync(() => {
			assert.deepEqual(fixture.binding.decodeFn(fixture.engine.inspectWorld()), {
				engine: "engine",
				worldIntegrity: true,
			});
		}),
	);
	return {
		...fixture,
		spawnFn: (
			itemUid: number,
			x: number,
			y = 0,
			space = fixture.readCheckpointFn().state.currentSpace,
		) => {
			const reply = fixture.commandFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid,
					origin: {
						space,
						position: {
							x,
							y,
						},
					},
				},
			});
			assert.equal(reply.outcome.kind, "ok");
			if (reply.outcome.kind !== "ok") throw new Error("Synthetic spawn was refused.");
			return StateItemSchema.parse(reply.outcome.result);
		},
		stepFn: () =>
			fixture.commandFn({
				op: "simulation.advance",
				payload: {
					steps: 1,
				},
			}),
	};
});
