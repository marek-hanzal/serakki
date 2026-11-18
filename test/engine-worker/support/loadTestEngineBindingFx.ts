import * as NodeServices from "@effect/platform-node/NodeServices";
import { Effect, FileSystem, Path } from "effect";
import { createWasmGameEngineFx } from "~/engine-worker/fx/createWasmGameEngineFx";

/** Tests read the canonical built image through real Node I/O, including inside jsdom. */
export const loadTestEngineBindingFx = () =>
	Effect.gen(function* () {
		const fs = yield* FileSystem.FileSystem;
		const path = yield* Path.Path;
		const bytes = yield* fs.readFile(
			path.resolve(process.cwd(), ".out/engine/wasm/serakki-engine.wasm"),
		);
		// jsdom replaces typed-array constructors; Node file bytes enter the test realm once.
		return yield* createWasmGameEngineFx(new Uint8Array(bytes));
	}).pipe(Effect.provide(NodeServices.layer));
