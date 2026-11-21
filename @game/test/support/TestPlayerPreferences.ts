import { PlayerPreferencesSchema } from "~/settings/schema/PlayerPreferencesSchema";

/** The snapshot a fresh host reads, for scenarios that install a preferences callback host. */
export const TestPlayerPreferences = PlayerPreferencesSchema.parse({});
