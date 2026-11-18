import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect } from "effect";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";

export namespace createEngineFixtureFx {
	export interface Command {
		readonly op: keyof typeof Skb2.Command;
		/** The authoritative C++ operation admits these raw wire fields; this fixture never evaluates them. */
		readonly payload: unknown;
	}
	export interface Props {
		readonly config: GameConfig;
		readonly initial?:
			| {
					readonly kind: "new";
					readonly random: GameRandomStateSchema.Type;
			  }
			| {
					readonly kind: "restore";
					readonly checkpoint: CheckpointSchema.Type;
			  };
		readonly preferences?: {
			readonly cheats: boolean;
			readonly simpleMode: boolean;
		};
	}
}

/** A scoped real C++ world. Tests issue explicit commands and inspect cold State DTOs. */
export const createEngineFixtureFx = Effect.fn("createEngineFixtureFx")(function* (
	{
		config,
		initial = {
			kind: "new",
			random: [
				1,
				2,
				3,
				4,
			],
		},
		preferences = {
			cheats: true,
			simpleMode: false,
		},
	}: createEngineFixtureFx.Props,
	loadFx: Effect.Effect<EngineBinding, unknown> = loadTestEngineBindingFx(),
) {
	const binding = yield* loadFx;
	const engine = yield* Effect.acquireRelease(
		Effect.try(() =>
			binding.createFn(
				binding.encodeFn({
					config: readCoreGameConfigFn(config),
					initial,
					preferences,
				}),
			),
		),
		(owned) => Effect.sync(() => owned.free()),
	);
	return {
		config,
		binding,
		engine,
		commandFn: (request: createEngineFixtureFx.Command) =>
			NativeCommandReplySchema.parse(
				binding.decodeFn(
					engine.command(
						binding.encodeFn({
							op: Skb2.Command[request.op],
							payload: request.payload,
						}),
					),
				),
			),
		readCheckpointFn: () => CheckpointSchema.parse(binding.decodeFn(engine.snapshot())),
	};
});
