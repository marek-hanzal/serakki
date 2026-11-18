import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import { Effect } from "effect";
import { createWasmGameEngineFx } from "~/engine-worker/fx/createWasmGameEngineFx";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";
import type { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { nativeEngineFx } from "./native-engine";

export interface ParityBinding {
	readonly name: "native" | "wasm";
	readonly binding: EngineBinding;
}

export const wasmArtifact =
	process.env.SERAKKI_WASM_ENGINE_PATH === undefined
		? fileURLToPath(new URL("../.out/engine/wasm/serakki-engine.wasm", import.meta.url))
		: resolve(process.env.SERAKKI_WASM_ENGINE_PATH);

/** The runner acquires both code images once, after its input fence, then passes them explicitly. */
export const createParityEnginesFx = () =>
	Effect.gen(function* () {
		const native = yield* nativeEngineFx;
		const bytes = yield* Effect.promise(() => readFile(wasmArtifact));
		const wasm = yield* createWasmGameEngineFx(bytes);
		return [
			{
				name: "native",
				binding: native,
			},
			{
				name: "wasm",
				binding: wasm,
			},
		] satisfies readonly ParityBinding[];
	});

/** Full inspection is cold proof; it must neither change checkpoint values nor repair them. */
export const inspectParityEngineFx = (
	{ name, binding }: ParityBinding,
	engine: GameEngine,
	checkpoint: CheckpointSchema.Type,
	allowUnstarted: boolean,
) =>
	Effect.sync(() => {
		const result = binding.decodeFn(engine.inspectWorld());
		assert.ok(typeof result === "object" && result !== null, `${name}: inspector object`);
		const integrity = Object.getOwnPropertyDescriptor(result, "worldIntegrity")?.value;
		assert.equal(typeof integrity, "boolean", `${name}: inspector integrity flag`);
		if (!allowUnstarted) assert.equal(integrity, true, `${name}: complete world integrity`);
		else {
			assert.equal(checkpoint.state.currentSpace, 0, `${name}: explicit unstarted phase`);
			assert.equal(checkpoint.state.spaces.length, 0, `${name}: unstarted Space population`);
			assert.equal(checkpoint.state.items.length, 0, `${name}: unstarted Item population`);
			assert.equal(checkpoint.state.jobs.length, 0, `${name}: unstarted Job population`);
		}
		assert.deepEqual(
			binding.decodeFn(engine.snapshot()),
			binding.decodeFn(binding.encodeFn(checkpoint)),
			`${name}: inspector changed checkpoint`,
		);
		return result;
	});
