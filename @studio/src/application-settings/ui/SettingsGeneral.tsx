import type { WindowModeSchema } from "~studio-electron/contract/window/WindowModeSchema";
import { StudioFormSectionDivider } from "~studio/studio-control/ui/StudioFormSectionDivider";
import { StudioSelect } from "~studio/studio-control/ui/StudioSelect";
import { AppWindow, Maximize, Monitor, type LucideIcon } from "lucide-react";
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
					<StudioFormSectionDivider title="Window" />
					<div data-ui="SettingsWindowModeOptions">
						<StudioSelect
							label="Window"
							actionLabel="window mode"
							size="control"
							fill
							disabled={model.blocked}
							value={model.windowMode}
							onChangeFn={model.selectWindowModeFn}
							options={WindowModeOptions}
						/>
					</div>
				</fieldset>
			)}
			<SettingsCursorSize />
		</section>
	);
};
