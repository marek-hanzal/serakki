import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { loadNodeWasmGameEngineFx } from "~test/engine-worker/support/loadNodeWasmGameEngineFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

/** A scoped WASM world for byte ownership and protocol probes. */
export const createEngineFixtureFx = Effect.fn("createEngineFixtureFx")(function* (
	config: GameConfig,
) {
	const binding = yield* loadNodeWasmGameEngineFx().pipe(Effect.provide(NodeServices.layer));
	const engine = yield* Effect.acquireRelease(
		Effect.try(() =>
			binding.createFn(
				binding.encodeFn({
					config: readCoreGameConfigFn(config),
					initial: {
						kind: "new",
						random: [
							1,
							2,
							3,
							4,
						],
					},
					preferences: {
						cheats: true,
						simpleMode: false,
					},
				}),
			),
		),
		(owned) => Effect.sync(() => owned.free()),
	);
	return {
		engine,
		commandFn: (request: {
			readonly op: keyof typeof Skb3.Command;
			readonly payload: unknown;
		}) =>
			NativeCommandReplySchema.parse(
				binding.decodeFn(
					engine.command(
						binding.encodeFn({
							op: Skb3.Command[request.op],
							payload: request.payload,
						}),
					),
				),
			),
		readCheckpointFn: () =>
			CheckpointSchema.parse(
				binding.decodeFn(
					engine.query(
						binding.encodeFn({
							op: Skb3.Query["checkpoint.save"],
							payload: {},
						}),
					),
				),
			),
	};
});
