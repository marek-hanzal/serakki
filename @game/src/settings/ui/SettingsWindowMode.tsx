import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { Select } from "~/primitive/ui/Select";
import { AppWindow, Maximize, Monitor, type LucideIcon } from "lucide-react";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useModelContext } from "~/settings/ui/useModelContext";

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

/** Native window mode, shown only where the host admits window control. */
export const SettingsWindowMode = () => {
	const { translate } = useGameTranslation();
	const model = useModelContext();
	if (model.selectWindowModeFn === undefined) return null;
	return (
		<fieldset
			className="mx-4 mb-4 grid gap-3"
			disabled={model.blocked}
		>
			<FormSectionDivider title={translate("Window")} />
			<div data-ui="SettingsWindowModeOptions">
				<Select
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
	);
};
