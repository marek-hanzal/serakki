import { Effect } from "effect";
import { createWasmGameEngineFx } from "~web/engine-worker/fx/createWasmGameEngineFx";

/** Browser Worker acquisition joins fetch/compile before admitting a session. */
export const loadWasmGameEngineFx = () =>
	Effect.tryPromise(async (signal) => {
		const response = await fetch(
			new URL("../../../../.out/engine/wasm/serakki-engine.wasm", import.meta.url),
			{
				signal,
			},
		);
		if (!response.ok) throw new Error(`Engine image fetch failed: ${response.status}.`);
		return new Uint8Array(await response.arrayBuffer());
	}).pipe(Effect.flatMap(createWasmGameEngineFx));
