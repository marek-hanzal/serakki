// long-file: 266 lines; one native SKB3 admission suite: malformed command bytes, unknown op codes and each Construct definition refusal share the engine fixture, checkpoint read and native-error decoding.
import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { createSessionConfigFn } from "~test/engine-worker/support/createSessionFixtureFx";
import { loadTestEngineBindingFx } from "~test/engine-worker/support/loadTestEngineBindingFx";
import { createJobTestConfig } from "~test/production-job/support/jobTestConfig";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { Skb3 } from "~/engine-worker/constant/Skb3";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { createConditionConstructInputsFn } from "./nativeSkb3Admission.test/conditionConstructInputs";
import {
	createIntervalConstructInputsFn,
	createMalformedCommandInputsFn,
} from "./nativeSkb3Admission.test/fixture";
import { createInteractionConstructInputsFn } from "./nativeSkb3Admission.test/interactionConstructInputs";
import { createItemPresentationConstructInputsFn } from "./nativeSkb3Admission.test/itemPresentationConstructInputs";
import { createMaterialConstructInputsFn } from "./nativeSkb3Admission.test/materialConstructInputs";
import { createOutcomeConstructInputsFn } from "./nativeSkb3Admission.test/outcomeConstructInputs";
import { createRecipeConstructInputsFn } from "./nativeSkb3Admission.test/recipeConstructInputs";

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
	return Uint8Array.from([
		0x53,
		0x4b,
		0x42,
		0x33,
		Skb3.MessageKind.Command,
		...opBytes,
	]);
};

const nativeErrorBytesFn = (error: unknown) =>
	z
		.object({
			nativeError: z.instanceof(Uint8Array),
		})
		.parse(error).nativeError;

const constructFailureFn = (binding: EngineBinding, input: unknown) => {
	const bytes = binding.encodeFn(input);
	try {
		binding.createFn(bytes).free();
	} catch (error) {
		return binding.decodeFn(nativeErrorBytesFn(error));
	}
	return undefined;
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
						return binding.decodeFn(nativeErrorBytesFn(error));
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
						{
							code: EngineErrorCode.InvalidMessage,
						},
					]),
				);

				const ops = [
					[
						23,
						EngineErrorCode.UnsupportedOperation,
					],
					[
						258,
						EngineErrorCode.InvalidMessage,
					],
					[
						Skb3.Query["publication.context"],
						EngineErrorCode.UnsupportedOperation,
					],
					[
						255,
						EngineErrorCode.UnsupportedOperation,
					],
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
							error: {
								code,
							},
						},
					})),
				);
				expect(saveFn(engine, binding.encodeFn)).toEqual(before);
				expect(
					commandFn({
						op: "world.setTime",
						payload: {
							timeOfDayMs: 1_000,
						},
					}),
				).toMatchObject({
					sequence: 1,
					outcome: {
						kind: "ok",
						result: null,
					},
				});
			}),
		),
	);
});

it("rejects invalid Interval definitions in Construct, including an Item absent at start", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createIntervalConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid) {
		expect(constructFailureFn(binding, input), name).toEqual({
			code: EngineErrorCode.InvalidMessage,
		});
	}
});

it("rejects invalid authored defaults in Construct, including unused Items and Spaces", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const base = readCoreGameConfigFn(prepareGameConfigFn(createSessionConfigFn()));
	const output = base.items[2]!;
	const unopened = { ...base.spaces[0]!, uid: 11, board: [] };
	const counter = { uid: 70, initial: 0, min: -1, max: 1 };
	const withCountersFn = (counters: readonly (typeof counter)[]) => ({
		...base,
		counters: [{ uid: counter.uid }],
		items: { ...base.items, [output.uid]: { ...output, counters } },
		spaces: [...base.spaces, unopened],
		music: {
			defaultPlaylistUid: 80,
			playlists: { 80: {} },
		},
	});
	const valid = withCountersFn([counter]);
	const construct = {
		preferences: { simpleMode: false },
		initial: { kind: "new", random: [1, 2, 3, 4] },
	};
	binding.createFn(binding.encodeFn({ ...construct, config: valid })).free();
	const invalid = [
		["unknown Counter", withCountersFn([{ ...counter, uid: 999 }])],
		["value outside Counter bounds", withCountersFn([{ ...counter, initial: 2 }])],
		["duplicate Counter on one Item", withCountersFn([counter, { ...counter, initial: 1 }])],
		[
			"unknown Atmosphere",
			{
				...valid,
				spaces: [...base.spaces, { ...unopened, atmosphereUid: 999 }],
			},
		],
		[
			"unknown default playlist",
			{
				...valid,
				music: { ...valid.music, defaultPlaylistUid: 999 },
			},
		],
	] as const;
	for (const [name, config] of invalid) {
		expect(constructFailureFn(binding, { ...construct, config }), name).toEqual({
			code: EngineErrorCode.InvalidMessage,
		});
	}
});

it("rejects invalid Outcome probabilities, weights and playlists in Construct even for dormant Items", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createOutcomeConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid)
		expect(constructFailureFn(binding, input), name).toEqual({
			code: EngineErrorCode.InvalidMessage,
		});
});

it("rejects invalid material selectors and quantity during Construct for an Item absent at start", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createMaterialConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid)
		expect(constructFailureFn(binding, input), name).toEqual({ code: EngineErrorCode.InvalidMessage });
});

it("rejects invalid Condition definitions in Construct even for an Item absent at start", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createConditionConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid) {
		expect(constructFailureFn(binding, input), name).toEqual({
			code: EngineErrorCode.InvalidMessage,
		});
	}
});

it("requires each Recipe gate to reference a Condition of its Item during Construct", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createRecipeConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid)
		expect(constructFailureFn(binding, input), name).toEqual({ code: EngineErrorCode.InvalidMessage });
});

it("rejects malformed Apply/Receive headers in Construct even for an Item absent at start", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createInteractionConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid)
		expect(constructFailureFn(binding, input), name).toEqual({ code: EngineErrorCode.InvalidMessage });
});

it("rejects invalid UI, trigger, and Artwork during Construct for an Item absent at start", async () => {
	const binding = await Effect.runPromise(loadTestEngineBindingFx());
	const { valid, invalid } = createItemPresentationConstructInputsFn();
	binding.createFn(binding.encodeFn(valid)).free();
	for (const [name, input] of invalid)
		expect(constructFailureFn(binding, input), name).toEqual({ code: EngineErrorCode.InvalidMessage });
});
