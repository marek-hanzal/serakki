import { Effect } from "effect";
import type { createHttpPreferencesFx } from "~/settings/fx/createHttpPreferencesFx";
import type { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";
import type { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/** Game's player client on the ordered preferences transport; it adds the tutorial write revision. */
export const createPlayerPreferencesFx = Effect.fn("createPlayerPreferencesFx")(
	(client: createHttpPreferencesFx.Output<PlayerPreferencesSchema.Type>) =>
		Effect.sync(() => {
			let tutorialWriteRevision = 0;
			return {
				readFx: client.readFx,
				updateFx: (patch) =>
					Effect.suspend(() => {
						if (patch.tutorialSeen !== undefined) tutorialWriteRevision += 1;
						return client.updateFx(patch);
					}),
				readTutorialWriteRevisionFn: () => tutorialWriteRevision,
				acknowledgeTutorialIfUnchangedFx: (writeRevision) =>
					client.decideUpdateFx(() =>
						writeRevision === tutorialWriteRevision
							? {
									tutorialSeen: true,
								}
							: undefined,
					),
			} satisfies PlayerPreferences;
		}),
);
