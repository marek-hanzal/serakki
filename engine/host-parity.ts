import { Skb2 } from "~/engine-worker/constant/Skb2";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import type { OutcomeFixture } from "./outcome-parity";
import { inspectParityEngineFx, wasmArtifact, type ParityBinding } from "./parity-engines";

const unsignedFn = (bytes: Uint8Array, offset: number) => {
	let value = 0;
	for (let index = 0; index < 5; index++) {
		const byte = bytes[offset + index];
		if (byte === undefined || (index === 4 && byte > 15)) return undefined;
		value += (byte & 127) * 2 ** (index * 7);
		if (byte < 128)
			return {
				value,
				next: offset + index + 1,
			};
	}
	return undefined;
};

/** Inspect the actual binary memory declaration; a target name is not a wasm32 proof. */
const readWasmMemoryFx = () =>
	Effect.gen(function* () {
		const bytes = yield* Effect.promise(() => readFile(wasmArtifact));
		return yield* Effect.sync(() => {
			assert.ok(WebAssembly.validate(bytes), "Actual WASM image validates");
			let at = 8;
			while (at < bytes.length) {
				const id = bytes[at++];
				const size = unsignedFn(bytes, at);
				assert.ok(size);
				const end = size.next + size.value;
				assert.ok(end <= bytes.length);
				at = size.next;
				if (id !== 5) {
					at = end;
					continue;
				}
				const count = unsignedFn(bytes, at);
				assert.ok(count);
				assert.equal(count.value, 1);
				const flags = unsignedFn(bytes, count.next);
				assert.ok(flags);
				assert.ok(
					flags.value === 0 || flags.value === 1,
					"Only an ordinary wasm32 memory is admitted",
				);
				const minimum = unsignedFn(bytes, flags.next);
				assert.ok(minimum);
				const maximum = flags.value === 1 ? unsignedFn(bytes, minimum.next) : undefined;
				if (flags.value === 1) assert.ok(maximum);
				assert.equal(maximum?.next ?? minimum.next, end);
				assert.ok(minimum.value <= 65536 && (maximum?.value ?? 0) <= 65536);
				return {
					addressBits: 32,
					shared: false,
					minimumPages: minimum.value,
					maximumPages: maximum?.value,
				};
			}
			throw new Error("The WASM image omitted its owned memory declaration.");
		});
	});

/** These host/lifetime probes are separate from the authored gameplay operation counts. */
export const runHostParityFx = (fixture: OutcomeFixture, bindings: readonly ParityBinding[]) =>
	Effect.gen(function* () {
		const memory = yield* readWasmMemoryFx();
		const rows = [];
		const initialCheckpoint = structuredClone(fixture.checkpoint);
		for (const host of bindings) {
			const { binding, name } = host;
			const input = binding.encodeFn({
				config: readCoreGameConfigFn(prepareGameConfigFn(fixture.config)),
				preferences: {
					cheats: false,
					simpleMode: false,
				},
				initial: {
					kind: "restore",
					checkpoint: initialCheckpoint,
				},
			});
			const padded = new Uint8Array(input.length + 14);
			padded.set(input, 7);
			const engine = binding.createFn(padded.subarray(7, padded.length - 7));
			let other: GameEngine | undefined;
			let inspections = 0;
			try {
				padded.fill(0);
				const initial = engine.snapshot();
				const checkpoint = binding.decodeFn(initial);
				const admitted = CheckpointSchema.parse(checkpoint);
				assert.deepEqual(admitted, checkpoint, name + ": host reader repaired data");
				const scalar = binding.decodeFn(binding.encodeFn(-0));
				assert.ok(Object.is(scalar, -0), name + ": common SKB2 codec negative zero");
				assert.deepEqual(
					checkpoint,
					binding.decodeFn(binding.encodeFn(initialCheckpoint)),
					name + ": ingress ownership and byteOffset",
				);
				const commands = {
					command: binding.encodeFn({
						op: Skb2.Command["game.acknowledgeEntry"],
						payload: {},
					}),
					query: binding.encodeFn({
						op: Skb2.Query["publication.context"],
						payload: {},
					}),
					control: binding.encodeFn({
						op: Skb2.Control["publication.reset"],
						payload: {},
					}),
				};
				const detached = new Uint8Array(8);
				structuredClone(detached.buffer, {
					transfer: [
						detached.buffer,
					],
				});
				yield* inspectParityEngineFx(host, engine, initialCheckpoint, false);
				inspections++;
				const failures = [];
				for (const method of [
					"command",
					"query",
					"control",
				] as const) {
					for (const [label, args] of [
						[
							"zero-arguments",
							[],
						],
						[
							"extra-argument",
							[
								commands[method],
								commands[method],
							],
						],
						[
							"wrong-view",
							[
								new Uint16Array(8),
							],
						],
						[
							"data-view",
							[
								new DataView(new ArrayBuffer(8)),
							],
						],
						[
							"shared-buffer",
							[
								new Uint8Array(new SharedArrayBuffer(8)),
							],
						],
						[
							"detached-buffer",
							[
								detached,
							],
						],
					] as const) {
						let errorName = "";
						assert.throws(
							() => Reflect.apply(engine[method], engine, args),
							(error: unknown) => {
								assert.ok(error instanceof Error);
								errorName = error.name;
								assert.equal(error.message, "");
								assert.equal(
									Object.getOwnPropertyDescriptor(error, "code")?.value,
									EngineErrorCode.InvalidNativeArguments,
								);
								return true;
							},
							name + "/" + method + "/" + label,
						);
						assert.deepEqual(
							binding.decodeFn(engine.snapshot()),
							checkpoint,
							name + ": rejected host input changed world",
						);
						yield* inspectParityEngineFx(host, engine, initialCheckpoint, false);
						inspections++;
						failures.push({
							errorName,
							method,
							label,
							code: EngineErrorCode.InvalidNativeArguments,
						});
					}
				}
				for (const bytes of [
					new Uint8Array(),
					new TextEncoder().encode("{}"),
					Uint8Array.of(83, 75, 66, 49),
					Uint8Array.of(83, 75, 66, 50, 2),
					Uint8Array.of(83, 75, 66, 50, 0, 4, 1, 0, 0, 0, 128),
				]) {
					assert.throws(
						() => engine.command(bytes),
						(error: unknown) => {
							assert.ok(error instanceof Error);
							assert.equal(error.message, "");
							assert.equal(
								Object.getOwnPropertyDescriptor(error, "code")?.value,
								EngineErrorCode.InvalidMessage,
							);
							const detail: unknown = Object.getOwnPropertyDescriptor(
								error,
								"nativeError",
							)?.value;
							assert.ok(detail instanceof Uint8Array);
							assert.deepEqual(binding.decodeFn(detail), {
								code: EngineErrorCode.InvalidMessage,
							});
							return true;
						},
					);
					assert.deepEqual(
						binding.decodeFn(engine.snapshot()),
						checkpoint,
						name + ": malformed bytes changed world",
					);
					yield* inspectParityEngineFx(host, engine, initialCheckpoint, false);
					inspections++;
				}
				const held = engine.snapshot(),
					original = held.slice();
				const request = new Uint8Array(commands.command.length + 6);
				request.set(commands.command, 3);
				const reply = engine.command(request.subarray(3, request.length - 3));
				request.fill(0);
				const after = engine.snapshot(),
					retained = after.slice();
				engine.query(commands.query);
				engine.control(commands.control);
				engine.diagnostics();
				engine.inspectWorld();
				assert.deepEqual(held, original, name + ": later calls overwrote retained output");
				reply.fill(0);
				assert.deepEqual(
					engine.snapshot(),
					retained,
					name + ": caller-owned reply mutated world",
				);
				const afterValue = binding.decodeFn(after);
				const afterCheckpoint = CheckpointSchema.parse(afterValue);
				assert.deepEqual(
					afterCheckpoint,
					afterValue,
					name + ": snapshot reader repaired host output",
				);
				yield* inspectParityEngineFx(host, engine, afterCheckpoint, false);
				inspections++;
				other = binding.createFn(input);
				engine.free();
				engine.free();
				for (const method of [
					"snapshot",
					"diagnostics",
					"inspectWorld",
				] as const)
					assert.throws(
						() => engine[method](),
						(error: unknown) => {
							assert.ok(error instanceof Error);
							assert.equal(error.message, "");
							assert.equal(
								Object.getOwnPropertyDescriptor(error, "code")?.value,
								EngineErrorCode.NativeEngineFailure,
							);
							return true;
						},
					);
				assert.deepEqual(
					other.snapshot(),
					initial,
					name + ": independent instance lifetime",
				);
				yield* inspectParityEngineFx(host, other, initialCheckpoint, false);
				inspections++;
				assert.deepEqual(after, retained, name + ": free invalidated owned output");
				rows.push({
					backend: name,
					inspections,
					hostRejections: failures,
					malformedByteCases: 5,
					outputOwnership: true,
					codecNegativeZero: true,
					independentInstances: true,
					releasedOwnerRejected: true,
				});
			} finally {
				other?.free();
				engine.free();
			}
		}
		return {
			memory,
			rows,
		};
	});
