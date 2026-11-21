import assert from "node:assert/strict";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { EngineBenchmarkUids } from "~benchmark/constant/EngineBenchmarkUids";
import { validateEngineBenchmarkGameplayFn } from "~benchmark/fn/validateEngineBenchmarkGameplayFn";
import type { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";

/** Settles the authored scenario's starting World through normal gameplay commands. */
export const prepareEngineBenchmarkFx = (
	input: EngineBenchmarkInputSchema.Type,
	binding: EngineBinding,
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const config = prepareGameConfigFn(input.config);
			const engine = yield* Effect.acquireRelease(
				Effect.sync(() =>
					binding.createFn(
						binding.encodeFn({
							config: readCoreGameConfigFn(config),
							preferences: {
								simpleMode: false,
								cheats: false,
							},
							initial: {
								kind: "new",
								random: [
									1,
									2,
									3,
									4,
								],
							},
						}),
					),
				),
				(engine) => Effect.sync(() => engine.free()),
			);
			const executeFx = (operation: unknown) =>
				Effect.sync(() => {
					const raw = binding.decodeFn(engine.command(binding.encodeFn(operation)));
					const reply = NativeCommandReplySchema.parse(raw);
					assert.deepEqual(reply, raw, "Setup reply reader repaired data");
					assert.equal(reply.outcome.kind, "ok", "Finite C++ setup command failed");
				});
			const checkpointFx = Effect.sync(() => {
				const raw = binding.decodeFn(
					engine.query(
						binding.encodeFn({
							op: Skb3.Query["checkpoint.save"],
							payload: {},
						}),
					),
				);
				const checkpoint = CheckpointSchema.parse(raw);
				assert.deepEqual(checkpoint, raw, "Setup checkpoint reader repaired data");
				return checkpoint;
			});
			yield* executeFx({
				op: Skb3.Command["game.start"],
				payload: {},
			});
			if (!input.ultra) {
				const started = yield* checkpointFx;
				for (const item of started.state.items) {
					const productionUid = config.itemById.get(item.itemUid)?.production?.lines[0]?.uid;
					if (productionUid !== undefined)
						yield* executeFx({
							op: Skb3.Command["production.start"],
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: item.id,
								productionUid,
							},
						});
				}
			}
			const checkpoint = yield* checkpointFx;
			const integrity = binding.decodeFn(engine.inspectWorld());
			assert.ok(typeof integrity === "object" && integrity !== null);
			assert.equal(Object.getOwnPropertyDescriptor(integrity, "worldIntegrity")?.value, true);
			assert.deepEqual(yield* checkpointFx, checkpoint, "Setup inspector changed the checkpoint");
			if (input.gameplay === undefined && !input.ultra)
				assert.equal(
					input.config.items[EngineBenchmarkUids.items.lifetime_0].interval?.[0].intervalMs,
					7 * SimulationStepMs,
				);
			if (input.gameplay !== undefined)
				assert.deepEqual(
					validateEngineBenchmarkGameplayFn({
						state: checkpoint.state,
						spaces: config.spaces,
						itemById: config.itemById,
						requested: input.gameplay,
					}),
					[],
				);
			return checkpoint;
		}),
	);
