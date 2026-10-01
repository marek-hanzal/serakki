import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { AppearanceAccentSchema } from "~electron/contract/appearance/AppearanceAccentSchema";
import { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";

/** The renderer host selects the accent transport without reading preload at construction. */
export const createElectronAppearanceAccentPreferencesFx = Effect.fn(
	"createElectronAppearanceAccentPreferencesFx",
)((getApiFn: () => Pick<SerakkiElectronApi.Api["appearance"], "readAccentFn">) =>
	Effect.succeed<AppearanceAccentPreferences>({
		readFx: Effect.tryPromise({
			try: async () => AppearanceAccentSchema.parse(await getApiFn().readAccentFn()),
			catch: (cause) =>
				new AppearanceAccentError({
					operation: "read",
					cause,
				}),
		}),
	}),
);
