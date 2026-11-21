import { z } from "zod";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameRandomStateSchema } from "~/game-random/schema/GameRandomStateSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { expect } from "vitest";

export namespace createEngineFixtureFx {
	export interface Command {
		readonly op: keyof typeof Skb3.Command;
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
	const commandFn = (request: createEngineFixtureFx.Command) =>
		NativeCommandReplySchema.parse(
			binding.decodeFn(
				engine.command(
					binding.encodeFn({
						op: Skb3.Command[request.op],
						payload: request.payload,
					}),
				),
			),
		);
	const queryFn = (op: keyof typeof Skb3.Query, payload: unknown) =>
		binding.decodeFn(
			engine.query(
				binding.encodeFn({
					op: Skb3.Query[op],
					payload,
				}),
			),
		);
	/** The live checkpoint: the durable save read with the World's transient holds from Studio inspection. */
	const readCheckpointFn = () => {
		const saved = CheckpointSchema.parse(queryFn("checkpoint.save", {}));
		const inspected = z
			.object({
				value: z.object({
					kind: z.literal("world"),
					value: z.unknown(),
				}),
			})
			.parse(
				queryFn("studio.inspectState", {
					focus: {
						kind: "world",
					},
				}),
			);
		return CheckpointSchema.parse({
			...saved,
			state: inspected.value.value,
		});
	};
	/** Asserts an admitted finite command and returns its result. */
	const resultFn = (reply: NativeCommandReplySchema.Type) => {
		if (reply.outcome.kind !== "ok")
			throw new Error(`Synthetic finite command was refused: ${JSON.stringify(reply)}`);
		return reply.outcome.result;
	};
	return {
		config,
		binding,
		engine,
		commandFn,
		readCheckpointFn,
		resultFn,
		advanceFn: (steps = 1) =>
			commandFn({
				op: "simulation.advance",
				payload: {
					steps,
				},
			}),
		startLineFn: (ownerItemId: number, productionUid: number) =>
			commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
				},
			}),
		/** Spawns one admitted Item; the Space defaults to the current runtime Space. */
		spawnFn: (
			itemUid: number,
			x: number,
			y = 0,
			space = readCheckpointFn().state.currentSpace,
		) =>
			StateItemSchema.parse(
				resultFn(
					commandFn({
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
					}),
				),
			),
		/** Removes the exact current revision of one live Item. */
		removeFn: (itemId: number) => {
			const item = readCheckpointFn().state.items.find(({ id }) => id === itemId);
			if (item === undefined) throw new Error(`Missing exact removal subject ${itemId}.`);
			return commandFn({
				op: "cheat.removeItem",
				payload: {
					origin: {
						kind: "tool",
					},
					item: {
						itemId,
						revision: item.revision,
					},
				},
			});
		},
	};
});

/** The same real C++ world after an admitted `game.start`. */
export const createStartedEngineFixtureFx = Effect.fn("createStartedEngineFixtureFx")(function* (
	props: createEngineFixtureFx.Props,
	loadFx?: Effect.Effect<EngineBinding, unknown>,
) {
	const fixture = yield* createEngineFixtureFx(props, loadFx);
	expect(
		fixture.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	return fixture;
});

/** A second real C++ world admitted from an exact cold checkpoint of the same prepared config. */
export const restoreEngineFixtureFx = (config: GameConfig, checkpoint: CheckpointSchema.Type) =>
	createEngineFixtureFx({
		config,
		initial: {
			kind: "restore",
			checkpoint,
		},
	});
