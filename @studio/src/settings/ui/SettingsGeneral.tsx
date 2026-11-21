import { SettingsCursorSize } from "~/settings/ui/SettingsCursorSize";
import { SettingsWindowMode } from "~/settings/ui/SettingsWindowMode";

/** Studio window and cursor preferences. */
export const SettingsGeneral = () => (
	<section
		className="grid"
		data-ui="SettingsGeneral"
	>
		<SettingsWindowMode />
		<SettingsCursorSize />
	</section>
);
