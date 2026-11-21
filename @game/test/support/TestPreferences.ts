import { defaultSoundSettings } from "~/application-settings/constant/defaultSoundSettings";
import { PreferencesSchema } from "~/application-settings/schema/PreferencesSchema";

/** The snapshot a fresh host reads, for scenarios that install a preferences callback host. */
export const TestPreferences = PreferencesSchema.parse({
	sound: defaultSoundSettings,
	cheats: false,
	lastPackageId: null,
});
