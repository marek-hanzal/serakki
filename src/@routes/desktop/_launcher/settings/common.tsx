import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";

const WindowModeOptions: ReadonlyArray<{
	readonly value: WindowModeSchema.Type;
	readonly label: string;
}> = [
	{
		value: "default",
		label: "Default",
	},
	{
		value: "bordered",
		label: "Bordered",
	},
	{
		value: "fullscreen",
		label: "Fullscreen",
	},
];

export const Route = createFileRoute("/desktop/_launcher/settings/common")({
	component: createClientOnlyFn(() => {
		const { translate } = useGameTranslation();

		const model = useModelContext();
		return (
			<section
				className="grid gap-5"
				data-ui="SettingsCommon"
			>
				{model.selectWindowModeFn === undefined ? null : (
					<fieldset
						className="grid gap-3"
						disabled={model.blocked}
					>
						<StudioFormSectionDivider title={translate("Window")} />
						<SegmentedControl
							options={WindowModeOptions.map((option) => ({
								...option,
								actionLabel: option.label,
								label: translate(option.label),
							}))}
							value={model.windowMode}
							pending={model.blocked}
							fill
							dataUi="SettingsWindowModeOptions"
							optionDataUi="SettingsSegmentedChoiceOption"
							onChangeFn={model.selectWindowModeFn}
						/>
						<p className="text-sm leading-6 text-muted">
							{translate(
								"Default uses the standard window size. Bordered fills the screen with its title bar. Fullscreen uses the native fullscreen space.",
							)}
						</p>
					</fieldset>
				)}
			</section>
		);
	}),
});
