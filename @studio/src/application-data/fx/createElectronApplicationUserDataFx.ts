import { Effect } from "effect";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import type { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";

/** The native host opens Studio's selected data directory. */
export const createElectronApplicationUserDataFx = Effect.fn("createElectronApplicationUserDataFx")(
	(getApiFn: () => SerakkiElectronApi.Api["userData"]) =>
		Effect.sync(
			() =>
				({
					openDirectoryFx: Effect.tryPromise({
						try: () => getApiFn().openDirectoryFn(),
						catch: (cause) => cause,
					}),
				}) satisfies ApplicationUserData,
		),
);
