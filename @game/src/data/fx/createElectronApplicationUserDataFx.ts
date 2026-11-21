import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { ApplicationUserData } from "~/data/service/ApplicationUserData";

/** Each desktop host opens its own selected data directory. */
export const createElectronApplicationUserDataFx = Effect.fn("createElectronApplicationUserDataFx")(
	(getApiFn: () => Pick<SerakkiElectronApi.Api["userData"], "openDirectoryFn">) =>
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
