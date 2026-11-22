import type { GameEngine } from "~/engine-worker/type/GameEngine";
import assert from "node:assert/strict";
import { Effect } from "effect";
import { expect, it } from "@effect/vitest";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { NativeCommandReplySchema } from "~/engine-worker/schema/NativeCommandReplySchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";

/** Reads the durable checkpoint bytes through the engine's save query. */
const saveFn = (engine: GameEngine, encodeFn: (value: unknown) => Uint8Array) =>
	engine.query(
		encodeFn({
			op: Skb3.Query["checkpoint.save"],
			payload: {},
		}),
	);

it.effect(
	"admits sliced input and keeps returned bytes owned through rejection, later calls and free",
	() =>
		Effect.gen(function* () {
			const binding = yield* loadTestEngineBindingFx();
			const input = binding.encodeFn({
				config: readCoreGameConfigFn(prepareGameConfigFn(createJobTestConfig())),
				preferences: {
					cheats: false,
					simpleMode: false,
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
			});
			const padded = new Uint8Array(input.length + 7);
			padded.set(input, 7);
			const engine = yield* Effect.acquireRelease(
				Effect.sync(() => binding.createFn(padded.subarray(7))),
				(value) => Effect.sync(() => value.free()),
			);
			const concurrent = yield* Effect.acquireRelease(
				Effect.sync(() => binding.createFn(input)),
				(value) => Effect.sync(() => value.free()),
			);
			const concurrentBefore = saveFn(concurrent, binding.encodeFn).slice();
			padded.fill(0);
			const start = engine.command(
				binding.encodeFn({
					op: Skb3.Command["game.start"],
					payload: {},
				}),
			);
			expect(NativeCommandReplySchema.parse(binding.decodeFn(start)).outcome.kind).toBe("ok");
			const held = saveFn(engine, binding.encodeFn);
			const before = held.slice();

			const detached = new Uint8Array(8);
			structuredClone(detached.buffer, {
				transfer: [
					detached.buffer,
				],
			});
			expect(() => engine.command(detached)).toThrow(
				expect.objectContaining({
					code: EngineErrorCode.InvalidNativeArguments,
				}),
			);
			assert.throws(
				() => engine.command(Uint8Array.of(0)),
				(error: unknown) => {
					assert.ok(error instanceof Error);
					assert.equal(
						Object.getOwnPropertyDescriptor(error, "code")?.value,
						EngineErrorCode.InvalidMessage,
					);
					const bytes: unknown = Object.getOwnPropertyDescriptor(
						error,
						"nativeError",
					)?.value;
					assert.ok(bytes instanceof Uint8Array);
					assert.deepEqual(binding.decodeFn(bytes), {
						code: EngineErrorCode.InvalidMessage,
					});
					return true;
				},
			);
			expect(saveFn(engine, binding.encodeFn)).toEqual(before);

			const reply = engine.command(
				binding.encodeFn({
					op: Skb3.Command["cheat.setSpeedUp"],
					payload: {
						enabled: true,
					},
				}),
			);
			expect(NativeCommandReplySchema.parse(binding.decodeFn(reply)).outcome.kind).toBe("ok");
			const updated = saveFn(engine, binding.encodeFn);
			expect(binding.decodeFn(updated)).toMatchObject({
				state: {
					cheats: {
						speedUpGameplay: true,
					},
				},
			});
			const updatedCopy = updated.slice();
			updated.fill(0);
			expect(saveFn(engine, binding.encodeFn)).toEqual(updatedCopy);
			engine.free();
			engine.free();
			expect(() => saveFn(engine, binding.encodeFn)).toThrow(
				expect.objectContaining({
					code: EngineErrorCode.NativeEngineFailure,
				}),
			);
			expect(held).toEqual(before);
			expect(saveFn(concurrent, binding.encodeFn)).toEqual(concurrentBefore);
		}),
);
