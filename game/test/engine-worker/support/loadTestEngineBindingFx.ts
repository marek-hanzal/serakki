import { Effect } from "effect";
import { resolve } from "node:path";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";

export const loadTestEngineBindingFx = () =>
	Effect.flatMap(
		Effect.sync(
			() =>
				process.env.SERAKKI_ENGINE_ADDON ??
				resolve(
					import.meta.dirname,
					"../../../../.out/engine",
					process.platform === "win32" ? "native-windows" : "native",
					"serakki-engine.node",
				),
		),
		loadNativeGameEngineFx,
	);
