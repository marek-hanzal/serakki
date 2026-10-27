import type { WindowModeSchema } from "~electron/contract/window/WindowModeSchema";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { SegmentedControl } from "~/ui/ui/SegmentedControl";
import { SettingsSimpleMode } from "~/application-settings/ui/SettingsSimpleMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsLanguage } from "~/application-settings/ui/SettingsLanguage";
import { SettingsCursorSize } from "~/application-settings/ui/SettingsCursorSize";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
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

/** Shared game preferences rendered from the canonical settings model. */
export const SettingsGame = () => {
	const { translate } = useGameTranslation();

	const model = useModelContext();
	return (
		<section
			className="grid"
			data-ui="SettingsGame"
		>
			{model.selectWindowModeFn === undefined ? null : (
				<fieldset
					className="mx-4 mb-4 grid gap-3"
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
				</fieldset>
			)}
			<SettingsLanguage />
			<SettingsCursorSize />
			{model.game === undefined ? null : (
				<SettingsSimpleMode
					game={model.game}
					disabled={model.blocked}
				/>
			)}
			<label
				className="ak-list-row ak-list-row-interactive flex cursor-pointer items-center justify-between gap-4 px-4 py-3 data-[ui-pending=true]:cursor-progress"
				{...readDataUiFn({
					dataUi: "SettingsCheatAvailability",
					state: {
						pending: model.blocked,
					},
				})}
			>
				<span className="text-sm font-semibold text-foreground">{translate("Cheats")}</span>
				<input
					type="checkbox"
					checked={model.cheatToolsAvailable}
					className="size-5 shrink-0 accent-accent"
					disabled={model.blocked}
					onChange={(event) =>
						model.setCheatToolsAvailableFn(event.currentTarget.checked)
					}
				/>
			</label>
		</section>
	);
};
