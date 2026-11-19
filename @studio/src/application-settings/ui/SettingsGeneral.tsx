import type { WindowModeSchema } from "~studio-electron/contract/window/WindowModeSchema";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { AppWindow, Maximize, Monitor, type LucideIcon } from "lucide-react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsCursorSize } from "~studio/application-settings/ui/SettingsCursorSize";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";
const WindowModeOptions: ReadonlyArray<{
	readonly value: WindowModeSchema.Type;
	readonly label: string;
	readonly description: string;
	readonly icon: LucideIcon;
}> = [
	{
		value: "default",
		label: "Default",
		description: "Use the standard window size and position.",
		icon: Monitor,
	},
	{
		value: "bordered",
		label: "Bordered",
		description: "Fill the work area with a title bar.",
		icon: AppWindow,
	},
	{
		value: "fullscreen",
		label: "Fullscreen",
		description: "Use native fullscreen.",
		icon: Maximize,
	},
];

/** Studio window and cursor preferences. */
export const SettingsGeneral = () => {
	const { translate } = useGameTranslation();

	const model = useModelContext();
	return (
		<section
			className="grid"
			data-ui="SettingsGeneral"
		>
			{model.selectWindowModeFn === undefined ? null : (
				<fieldset
					className="mx-4 mb-4 grid gap-3"
					disabled={model.blocked}
				>
					<StudioFormSectionDivider title={translate("Window")} />
					<div data-ui="SettingsWindowModeOptions">
						<StudioSelect
							label={translate("Window")}
							actionLabel="window mode"
							size="control"
							fill
							disabled={model.blocked}
							value={model.windowMode}
							onChangeFn={model.selectWindowModeFn}
							options={WindowModeOptions.map((option) => ({
								...option,
								label: translate(option.label),
								description: translate(option.description),
							}))}
						/>
					</div>
				</fieldset>
			)}
			<SettingsCursorSize />
		</section>
	);
};
