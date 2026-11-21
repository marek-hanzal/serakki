import { Effect } from "effect";
import type { Preferences } from "~/application-settings/service/Preferences";
import { TestPreferences } from "~test/support/TestPreferences";

/** A host that reads the fresh snapshot and accepts and discards every write. */
export const FixedPreferences: Preferences = {
	readFx: Effect.succeed(TestPreferences),
	updateFx: () => Effect.void,
	readTutorialWriteRevisionFn: () => 0,
	acknowledgeTutorialIfUnchangedFx: () => Effect.void,
};
