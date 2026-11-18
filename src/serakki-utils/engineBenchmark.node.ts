import { createHash } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
import { Effect } from "effect";
import { fileURLToPath } from "node:url";
import { NodeEngineWasmUrl } from "~/engine-worker/constant/NodeEngineWasmUrl";
import { createWasmGameEngineFx } from "~/engine-worker/fx/createWasmGameEngineFx";
import { EngineBenchmarkInputSchema } from "~/serakki-utils/schema/EngineBenchmarkInputSchema";
import { prepareEngineBenchmarkFx } from "~/serakki-utils/fx/prepareEngineBenchmarkFx";
import { runPreparedEngineBenchmarkFx } from "~/serakki-utils/fx/runPreparedEngineBenchmarkFx";

// This repository child uses the same C++ setup and public-call sampler as the paired runner.
const result = await Effect.runPromise(
	Effect.scoped(
		Effect.gen(function* () {
			const input = EngineBenchmarkInputSchema.parse(
				JSON.parse(yield* Effect.promise(() => readFile(process.argv[2], "utf8"))),
			);
			const readAt = performance.now();
			const bytes = yield* Effect.promise(() =>
				readFile(fileURLToPath(new URL(NodeEngineWasmUrl))),
			);
			const imageReadMs = performance.now() - readAt,
				compileAt = performance.now();
			const binding = yield* createWasmGameEngineFx(bytes);
			const wasmCompileModuleMs = performance.now() - compileAt;
			const prepared = yield* prepareEngineBenchmarkFx(input, binding);
			const measured = yield* runPreparedEngineBenchmarkFx({
				input: prepared,
				binding,
				backend: "wasm",
				boundary: "command",
				startup: {
					imageReadMs,
					wasmCompileModuleMs,
					nativeModuleLoadMs: 0,
				},
			});
			return {
				...measured,
				imageSha256: createHash("sha256").update(bytes).digest("hex"),
			};
		}),
	),
);
await writeFile(process.argv[3] + ".diagnostic.json", JSON.stringify(result));
await writeFile(process.argv[3], JSON.stringify(result.whole));
