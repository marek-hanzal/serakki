import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createMalformedCommandInputsFn,
	createMalformedRawValueQueriesFn,
} from "./nativeSkb3Admission.test/fixture";

/** Reads the durable checkpoint bytes through the engine's save query. */
const saveFn = (engine: GameEngine, encodeFn: (value: unknown) => Uint8Array) =>
	engine.query(
		encodeFn({
			op: Skb3.Query["checkpoint.save"],
			payload: {},
		}),
	);

const engineFx = () =>
	createEngineFixtureFx({
		config: prepareGameConfigFn(createJobTestConfig()),
	});

const commandBytesWithOpFn = (op: number) => {
	const opBytes: number[] = [];
	let v = op;
	while (v >= 0x80) {
		opBytes.push((v & 0x7f) | 0x80);
		v = Math.floor(v / 128);
	}
	opBytes.push(v);
	return Uint8Array.from([0x53, 0x4b, 0x42, 0x33, Skb3.MessageKind.Command, 0, ...opBytes]);
};

it("refuses malformed SKB3 input and unknown command op codes before dispatch without changing the world", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { binding, engine, commandFn } = yield* engineFx();
				const before = saveFn(engine, binding.encodeFn);
				const refusalFn = (fn: () => Uint8Array) => {
					try {
						return binding.decodeFn(fn());
					} catch (error) {
						const { nativeError } = z
							.object({
								nativeError: z.instanceof(Uint8Array),
							})
							.parse(error);
						return binding.decodeFn(nativeError);
					}
				};
				const malformedCommands = createMalformedCommandInputsFn(binding.encodeFn);
				expect(
					malformedCommands.map(([name, input]) => [
						name,
						refusalFn(() => engine.command(input)),
					]),
				).toEqual(
					malformedCommands.map(([name]) => [
						name,
						{ code: EngineErrorCode.InvalidMessage },
					]),
				);

				const malformedQueries = createMalformedRawValueQueriesFn();
				expect(
					malformedQueries.map(([name, input]) => [
						name,
						refusalFn(() => engine.query(input)),
					]),
				).toEqual(
					malformedQueries.map(([name]) => [
						name,
						{ code: EngineErrorCode.InvalidMessage },
					]),
				);

				const ops = [
					[258, EngineErrorCode.InvalidMessage],
					[Skb3.Query["publication.context"], EngineErrorCode.UnsupportedOperation],
					[255, EngineErrorCode.UnsupportedOperation],
				] as const;
				expect(
					ops.map(([op]) => refusalFn(() => engine.command(commandBytesWithOpFn(op)))),
				).toEqual(
					ops.map(([, code]) => ({
						sequence: 0,
						identityCursor: 0,
						events: [],
						outcome: {
							kind: "error",
							error: { code },
						},
					})),
				);
				expect(saveFn(engine, binding.encodeFn)).toEqual(before);
				expect(
					commandFn({
						op: "game.acknowledgeEntry",
						payload: {},
					}),
				).toMatchObject({
					sequence: 1,
					outcome: {
						kind: "ok",
						result: true,
					},
				});
			}),
		),
	);
});

it("reads 8000 nested SKB3 arrays without exhausting the native stack", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { binding, engine } = yield* engineFx();
				let nested: unknown = null;
				for (let depth = 0; depth < 8000; depth++) nested = [nested];
				expect(() =>
					engine.query(
						binding.encodeFn({
							op: Skb3.Query["checkpoint.validate"],
							payload: {
								checkpoint: nested,
							},
						}),
					),
				).toThrow(
					expect.objectContaining({
						code: EngineErrorCode.InvalidRuntime,
					}),
				);
			}),
		),
	);
});
