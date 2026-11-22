import { Effect } from "effect";
import { loadNativeGameEngineFx } from "~/engine-worker/fx/loadNativeGameEngineFx";

export const loadTestEngineBindingFx = () =>
	Effect.flatMap(
		Effect.try(() => {
			const filename = process.env.SERAKKI_ENGINE;
			if (!filename)
				throw new Error("Run mise run test to select the current native engine.");
			return filename;
		}),
		loadNativeGameEngineFx,
	);
