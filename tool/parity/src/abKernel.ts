import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import { z } from "zod";
import { Skb2 } from "~/engine-worker/constant/Skb2";
import { readPreviousBoardWitnessFn } from "~/engine-worker/fn/readPreviousBoardWitnessFn";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";
import { EnginePublicationSchema } from "~/engine-worker/schema/EnginePublicationSchema";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { readCoreGameConfigFn } from "~/game-config/fn/readCoreGameConfigFn";
import { prepareEngineBenchmarkFx } from "~benchmark/fx/prepareEngineBenchmarkFx";
import { EngineBenchmarkInputSchema } from "~benchmark/schema/EngineBenchmarkInputSchema";
import { PreparedEngineBenchmarkSchema } from "~benchmark/schema/PreparedEngineBenchmarkSchema";
import { createParityIdentityFn } from "~parity/fn/createParityIdentityFn";
import { loadParityBindingFx } from "~parity/fx/loadParityBindingFx";

// Usage: abKernel.mjs warm _ _ <engine spec>
//        abKernel.mjs prepare <input.json> <prepared.json> <reference addon>
//        abKernel.mjs measure <prepared.json> <result.json> <engine spec> <workload> <warmup> <measured> <facts|no-facts>
const [mode, inputPath, resultPath, engine, workload, warmup, measured, facts] =
	process.argv.slice(2);
const workloadSchema = z.enum([
	"tick",
	"snapshot",
	"session",
]);
const contextSchema = z.object({
	hasBoardFacts: z.boolean(),
	boardEpoch: z.number(),
});
// The stamps a publication is consumed by.
const stampsSchema = z.object({
	readSequence: z.number(),
	viewRevision: z.number(),
	resetRevision: z.number(),
	liveCurrentSpaceChanged: z
		.object({
			sequence: z.number(),
		})
		.nullable(),
});

// Key order is a codec detail: the digest hashes sorted keys.
const stableFn = (value: unknown): unknown =>
	Array.isArray(value)
		? value.map(stableFn)
		: value !== null && typeof value === "object"
			? Object.fromEntries(
					Object.entries(value)
						.sort(([left], [right]) => (left < right ? -1 : left > right ? 1 : 0))
						.map(([key, entry]) => [
							key,
							stableFn(entry),
						]),
				)
			: value;

const measureFx = Effect.gen(function* () {
	const input = PreparedEngineBenchmarkSchema.parse(
		JSON.parse(yield* Effect.promise(() => readFile(inputPath, "utf8"))),
	);
	const kind = workloadSchema.parse(workload);
	const loadAt = performance.now();
	const binding = yield* loadParityBindingFx(engine);
	const loadMs = performance.now() - loadAt;
	const preferences = {
		simpleMode: false,
		cheats: false,
	};
	// Both engines read the same configuration: preparing it is not startup.
	const config = readCoreGameConfigFn(prepareGameConfigFn(input.config));
	const createAt = performance.now();
	const instance = binding.createFn(
		binding.encodeFn({
			config,
			preferences,
			initial: {
				kind: "restore",
				checkpoint: input.checkpoint,
			},
			// Unless asked for facts, the candidate runs as the Game does without diagnostics.
			...(engine.startsWith("skb3:") && facts !== "facts"
				? {
						facts: false,
					}
				: {}),
		}),
	);
	const createMs = performance.now() - createAt;
	const query = (op: number, payload: unknown) =>
		binding.decodeFn(
			instance.query(
				binding.encodeFn({
					op,
					payload,
				}),
			),
		);
	const control = (op: number, payload: unknown) =>
		binding.decodeFn(
			instance.control(
				binding.encodeFn({
					op,
					payload,
				}),
			),
		);
	const advance = {
		op: Skb2.Command["simulation.advance"],
		payload: {
			steps: 1,
		},
	};
	// A restored Game mounts as the Game Worker does: preferences, then the Board observation.
	if (kind === "session") {
		binding.decodeFn(
			instance.command(
				binding.encodeFn({
					op: Skb2.Command["session.preferences"],
					payload: preferences,
				}),
			),
		);
		control(Skb2.Control["view.set"], {
			viewRevision: 1,
			boardObservationRevision: 1,
			detail: null,
		});
	}
	let board: z.infer<typeof EnginePublicationSchema>["view"]["board"] = null;
	const samples: number[] = [];
	const ticks = Number(warmup) + Number(measured);
	for (let tick = 1; tick <= ticks; tick++) {
		const at = performance.now();
		binding.decodeFn(instance.command(binding.encodeFn(advance)));
		let publication: unknown;
		if (kind === "snapshot") binding.decodeFn(instance.snapshot());
		else if (kind === "session") {
			const context = query(Skb2.Query["publication.context"], {});
			publication = query(Skb2.Query["publication.read"], {
				previousBoard: readPreviousBoardWitnessFn(contextSchema.parse(context), board),
			});
			const { readSequence, viewRevision, resetRevision, liveCurrentSpaceChanged } =
				stampsSchema.parse(publication);
			control(Skb2.Control["publication.consume"], {
				throughSequence: readSequence,
				viewRevision,
				resetRevision,
				navigationSequence: liveCurrentSpaceChanged?.sequence ?? null,
			});
			if (tick % 10 === 0) query(Skb2.Query["board.read"], {});
			if (tick % 300 === 0) query(Skb2.Query["checkpoint.save"], {});
		}
		if (tick > Number(warmup)) samples.push(performance.now() - at);
		// The host binds the delivered Board for the next witness outside the measured call.
		if (publication !== undefined) board = EnginePublicationSchema.parse(publication).view.board;
	}
	const state = createParityIdentityFn().toCanonicalFn(binding.decodeFn(instance.snapshot()));
	const stateHash = createHash("sha256")
		.update(JSON.stringify(stableFn(state)))
		.digest("hex");
	const rssBytes = process.memoryUsage().rss;
	instance.free();
	return {
		engine,
		workload: kind,
		loadMs,
		createMs,
		samples,
		stateHash,
		rssBytes,
		// `maxRSS` is in KiB.
		peakRssBytes: process.resourceUsage().maxRSS * 1024,
	};
});

const prepareFx = Effect.scoped(
	Effect.gen(function* () {
		const raw: unknown = JSON.parse(yield* Effect.promise(() => readFile(inputPath, "utf8")));
		return yield* prepareEngineBenchmarkFx(
			EngineBenchmarkInputSchema.parse(raw),
			yield* loadNativeGameEngineFx(engine),
		);
	}),
);
// A freshly written binary's first load pays the system's verification: warming keeps it out of every timing.
if (mode === "warm") await Effect.runPromise(loadParityBindingFx(engine));
else
	await writeFile(
		resultPath,
		JSON.stringify(
			mode === "prepare" ? await Effect.runPromise(prepareFx) : await Effect.runPromise(measureFx),
		) + "\n",
	);
