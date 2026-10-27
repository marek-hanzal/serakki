import { SettingsSimpleMode } from "~/application-settings/ui/SettingsSimpleMode";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { SettingsLanguage } from "~/application-settings/ui/SettingsLanguage";
import { SettingsCursorSize } from "~/application-settings/ui/SettingsCursorSize";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
/** Shared game preferences rendered from the canonical settings model. */
export const SettingsGame = () => {
	const { translate } = useGameTranslation();

	const model = useModelContext();
	return (
		<section
			className="grid"
			data-ui="SettingsGame"
		>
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
				<span className="grid gap-1">
					<span className="text-sm font-semibold text-foreground">
						{translate("Cheat tools")}
					</span>
					<span className="text-sm leading-5 text-muted">
						{translate(
							"Make the optional Cheats page available in each Game menu. Cheat mode is enabled separately for every save.",
						)}
					</span>
				</span>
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
