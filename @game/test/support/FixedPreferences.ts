import { Effect } from "effect";
import type { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import { TestPlayerPreferences } from "~test/support/TestPlayerPreferences";

/** A host that reads the fresh snapshot and accepts and discards every write. */
export const FixedPreferences: PlayerPreferences = {
	readFx: Effect.succeed(TestPlayerPreferences),
	updateFx: () => Effect.void,
	readTutorialWriteRevisionFn: () => 0,
	acknowledgeTutorialIfUnchangedFx: () => Effect.void,
};
