import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { EngineReadReplySchema } from "~/engine-worker/schema/EngineReadReplySchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import type { CoreGameConfig } from "~/game-config/type/CoreGameConfig";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** Validates a live checkpoint and proves that a new native engine saves exactly the same bytes. */
export const restoreFx = (binding: EngineBinding, engine: GameEngine, config: CoreGameConfig) =>
	Effect.sync(() => {
		const save = binding.encodeFn({
			op: Skb3.Query["checkpoint.save"],
			payload: {},
		});
		const before = engine.query(save);
		const checkpoint = CheckpointSchema.parse(binding.decodeFn(before));
		const validation = binding.encodeFn({
			op: Skb3.Query["checkpoint.validate"],
			payload: {
				checkpoint,
			},
		});
		assert.deepEqual(EngineReadReplySchema.parse(binding.decodeFn(engine.query(validation))), {
			readSequence: checkpoint.sequence,
			identityCursor: checkpoint.identityCursor,
			value: {},
		});
		const restored = binding.createFn(
			binding.encodeFn({
				config,
				preferences: {
					simpleMode: false,
				},
				initial: {
					kind: "restore",
					checkpoint,
				},
			}),
		);
		try {
			assert.equal(
				Buffer.compare(restored.query(save), before),
				0,
				"Restored checkpoint bytes differ.",
			);
		} catch (error) {
			restored.free();
			throw error;
		}
		return restored;
	});
