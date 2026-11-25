import assert from "node:assert/strict";
import { Buffer } from "node:buffer";
import { isDeepStrictEqual } from "node:util";
import { Effect } from "effect";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { readBoardFn } from "../../board/fn/readBoardFn";
import { divergeFn } from "../../diagnostic/fn/divergeFn";
import type { ScenarioSchema } from "../../scenario/schema/ScenarioSchema";
import { createWorldFn } from "../../world/fn/createWorldFn";

/** Drives both engines through the exact byte API and destroys the restored branch at every cut. */
export const openPairFx = ({
	scenario,
	addon,
	output,
	positionFn,
}: {
	scenario: ScenarioSchema.Type;
	addon: string;
	output: string;
	positionFn: () => {
		cycle: number;
		tick: number;
	};
}) =>
	Effect.gen(function* () {
		const binding = yield* loadNativeGameEngineFx(addon);
		const config = readCoreGameConfigFn(
			prepareGameConfigFn(GameConfigSchema.parse(createWorldFn(scenario.world))),
		);
		const encodeConstructFn = (initial: unknown) =>
			binding.encodeFn({
				config,
				preferences: {
					simpleMode: false,
				},
				initial,
			});
		const start = encodeConstructFn({
			kind: "new",
			random: scenario.seed,
		});
		const reference = binding.createFn(start);
		let restored: GameEngine | undefined;
		try {
			restored = binding.createFn(start);
		} catch (error) {
			reference.free();
			throw error;
		}
		let command = 0;
		let checkpoint:
			| {
					readonly bytes: Uint8Array;
					readonly command: number;
			  }
			| undefined;
		const failFn = (
			operation: string,
			input: Uint8Array,
			details: {
				expected?: Uint8Array;
				actual?: Uint8Array;
				cause?: unknown;
			},
		) =>
			divergeFn({
				output,
				...positionFn(),
				operation,
				command,
				checkpoint,
				input,
				...details,
			});
		const restoredFn = () => {
			assert.ok(restored, "The restored Session must be active.");
			return restored;
		};
		const releaseFn = () => {
			const live = restored;
			restored = undefined;
			live?.free();
		};
		const callFn = (
			engine: GameEngine,
			kind: "query" | "command",
			op: string,
			input: Uint8Array,
			expected?: Uint8Array,
		) => {
			try {
				return engine[kind](input);
			} catch (cause) {
				return failFn(op, input, {
					expected,
					cause,
				});
			}
		};
		const equalFn = (op: string, input: Uint8Array, expected: Uint8Array, actual: Uint8Array) => {
			if (Buffer.compare(expected, actual) !== 0)
				failFn(op, input, {
					expected,
					actual,
				});
		};
		const saveInput = binding.encodeFn({
			op: Skb3.Query["checkpoint.save"],
			payload: {},
		});
		const tickInput = binding.encodeFn({
			op: Skb3.Command["simulation.advance"],
			payload: {
				steps: 1,
			},
		});
		const checkpointFn = () => {
			const op = "checkpoint.save";
			const expected = callFn(reference, "query", op, saveInput);
			const then = performance.now();
			const bytes = callFn(restoredFn(), "query", op, saveInput, expected);
			const saveMs = performance.now() - then;
			equalFn(op, saveInput, expected, bytes);
			checkpoint = {
				bytes,
				command,
			};
			return {
				bytes,
				saveMs,
			};
		};
		const commandFn = (op: keyof typeof Skb3.Command, input: Uint8Array) => {
			command++;
			const expected = callFn(reference, "command", op, input);
			const actual = callFn(restoredFn(), "command", op, input, expected);
			equalFn(op, input, expected, actual);
			const { outcome } = NativeCommandReplySchema.parse(binding.decodeFn(actual));
			if (outcome.kind === "error")
				throw new Error(
					`Scenario command ${op} was refused by both Sessions. ${JSON.stringify(outcome.error)}`,
				);
			return outcome.result;
		};
		return {
			commandFn: (op: keyof typeof Skb3.Command, payload: unknown) =>
				commandFn(
					op,
					binding.encodeFn({
						op: Skb3.Command[op],
						payload,
					}),
				),
			tickFn: () => {
				const then = performance.now();
				const result = commandFn("simulation.advance", tickInput);
				assert.equal(result, SimulationStepMs);
				return performance.now() - then;
			},
			checkpointFn: () => CheckpointSchema.parse(binding.decodeFn(checkpointFn().bytes)),
			boardFn: (space: number) => {
				const op = "board.read";
				const input = binding.encodeFn({
					op: Skb3.Query[op],
					payload: {
						space,
					},
				});
				const expected = callFn(reference, "query", op, input);
				const actual = callFn(restoredFn(), "query", op, input, expected);
				let equal: boolean;
				try {
					equal = isDeepStrictEqual(
						readBoardFn(binding.decodeFn(expected)),
						readBoardFn(binding.decodeFn(actual)),
					);
				} catch (cause) {
					return failFn(op, input, {
						expected,
						actual,
						cause,
					});
				}
				if (!equal)
					failFn(op, input, {
						expected,
						actual,
					});
			},
			restoreFn: () => {
				const { bytes, saveMs } = checkpointFn();
				const then = performance.now();
				const input = encodeConstructFn({
					kind: "restore",
					checkpoint: binding.decodeFn(bytes),
				});
				releaseFn();
				try {
					restored = binding.createFn(input);
				} catch (cause) {
					failFn("construct.restore", input, {
						cause,
					});
				}
				const restoreMs = performance.now() - then;
				const observed = callFn(
					restoredFn(),
					"query",
					"checkpoint.save after restore",
					saveInput,
					bytes,
				);
				equalFn("checkpoint.save after restore", saveInput, bytes, observed);
				return {
					saveMs,
					restoreMs,
					checkpointBytes: bytes.byteLength,
				};
			},
			commandsFn: () => command,
			freeFn: () => {
				releaseFn();
				reference.free();
			},
		};
	});
