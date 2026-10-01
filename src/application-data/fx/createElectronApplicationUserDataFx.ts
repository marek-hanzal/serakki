import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { ApplicationUserData } from "~/application-data/service/ApplicationUserData";

/** Confirmation remains in Settings and trusted reset authorization remains in main. */
export const createElectronApplicationUserDataFx = Effect.fn("createElectronApplicationUserDataFx")(
	(getApiFn: () => SerakkiElectronApi.Api["userData"]) =>
		Effect.sync(
			() =>
				({
					openDirectoryFx: Effect.tryPromise({
						try: () => getApiFn().openDirectoryFn(),
						catch: (cause) => cause,
					}),
					hardResetFx: Effect.tryPromise({
						try: () => getApiFn().hardResetFn(),
						catch: (cause) => cause,
					}),
				}) satisfies ApplicationUserData,
		),
);
