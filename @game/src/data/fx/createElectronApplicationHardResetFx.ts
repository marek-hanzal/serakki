import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { ApplicationHardReset } from "~/data/service/ApplicationHardReset";

/** Confirmation remains in Settings and trusted reset authorization remains in main. */
export const createElectronApplicationHardResetFx = Effect.fn(
	"createElectronApplicationHardResetFx",
)((getApiFn: () => Pick<SerakkiElectronApi.Api["userData"], "hardResetFn">) =>
	Effect.sync(
		() =>
			({
				requestFx: Effect.tryPromise({
					try: () => getApiFn().hardResetFn(),
					catch: (cause) => cause,
				}),
			}) satisfies ApplicationHardReset,
	),
);
