import { Effect } from "effect";
import type { AppearanceAccentPreferences } from "~/application-settings/service/AppearanceAccentPreferences";
import { AppearanceAccentSchema } from "~/application-settings/schema/AppearanceAccentSchema";
import { AppearanceAccentError } from "~/application-settings/error/AppearanceAccentError";

/** Provides callback appearance selection to higher-level launcher scenarios. */
export const createTestAppearanceAccentPreferencesFx = Effect.fn(
	"createTestAppearanceAccentPreferencesFx",
)(
	(
		getApiFn: () => {
			readAccentFn: () => Promise<AppearanceAccentSchema.Type>;
		},
	) =>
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
