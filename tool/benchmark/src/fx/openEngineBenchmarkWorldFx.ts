import assert from "node:assert/strict";
import { Effect } from "effect";
import { match } from "ts-pattern";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { EngineWorkerContextSchema } from "~/engine-worker/schema/EngineWorkerContextSchema";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { CoreGameConfig } from "~/game-config/type/CoreGameConfig";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";

type Command = {
	readonly op: number;
	readonly payload: object;
};

/** Owns the native World and keeps receipt validation outside the tick timing window. */
export const openEngineBenchmarkWorldFx = (
	binding: EngineBinding,
	config: CoreGameConfig,
	checkpoint?: CheckpointSchema.Type,
) =>
	Effect.gen(function* () {
		const engine = yield* Effect.acquireRelease(
			Effect.sync(() =>
				binding.createFn(
					binding.encodeFn({
						config,
						preferences: {
							simpleMode: false,
						},
						initial:
							checkpoint === undefined
								? {
										kind: "new",
										random: [
											1,
											2,
											3,
											4,
										],
									}
								: {
										kind: "restore",
										checkpoint,
									},
					}),
				),
			),
			(engine) => Effect.sync(() => engine.free()),
		);
		const readOutcomeFn = (raw: unknown) => {
			const reply = NativeCommandReplySchema.parse(raw);
			assert.deepEqual(reply, raw, "Benchmark reply reader repaired data");
			return reply.outcome;
		};
		const commandFn = (operation: Command) =>
			match(readOutcomeFn(binding.decodeFn(engine.command(binding.encodeFn(operation)))))
				.with(
					{
						kind: "ok",
					},
					({ result }) => result,
				)
				.with(
					{
						kind: "error",
					},
					({ error }) => {
						throw new Error(`Benchmark command ${operation.op} failed: ${JSON.stringify(error)}`);
					},
				)
				.exhaustive();
		const startGameFn = () =>
			commandFn({
				op: Skb3.Command["game.start"],
				payload: {},
			});
		const startJobFn = (ownerItemId: number, productionUid: number) =>
			commandFn({
				op: Skb3.Command["production.start"],
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
				},
			});
		const queryFn = (op: number) =>
			binding.decodeFn(
				engine.query(
					binding.encodeFn({
						op,
						payload: {},
					}),
				),
			);
		const contextFn = () =>
			EngineWorkerContextSchema.parse(queryFn(Skb3.Query["publication.context"]));
		const checkpointFn = () => {
			const raw = queryFn(Skb3.Query["checkpoint.save"]);
			const parsed = CheckpointSchema.parse(raw);
			assert.deepEqual(parsed, raw, "Benchmark checkpoint reader repaired data");
			return parsed;
		};
		const advance = {
			op: Skb3.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
		};
		const advanceTickFn = () => assert.equal(commandFn(advance), SimulationStepMs);
		const measureTickFn = () => {
			const started = performance.now();
			const raw = binding.decodeFn(engine.command(binding.encodeFn(advance)));
			const elapsed = performance.now() - started;
			assert.deepEqual(readOutcomeFn(raw), {
				kind: "ok",
				result: SimulationStepMs,
			});
			return elapsed;
		};
		return {
			startGameFn,
			startJobFn,
			contextFn,
			checkpointFn,
			advanceTickFn,
			measureTickFn,
		} as const;
	});
