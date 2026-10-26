import { useModelContext } from "~/application-settings/ui/useModelContext";
import { GameLanguageOptions } from "~/game-language/constant/GameLanguageOptions";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { StudioSelect } from "~/studio-control/ui/StudioSelect";

export const SettingsLanguage = () => {
	const model = useModelContext();
	const { translate } = useGameTranslation();
	return (
		<div
			className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
			data-ui="SettingsLanguage"
		>
			<span className="grid gap-1">
				<span className="text-sm font-semibold text-foreground">
					{translate("Language")}
				</span>
				<span className="text-sm leading-5 text-muted">
					{translate("Language for menus and game controls.")}
				</span>
			</span>
			<StudioSelect
				actionLabel="language"
				label={translate("Language")}
				size="control"
				disabled={model.blocked}
				options={GameLanguageOptions}
				value={model.gameLanguage}
				onChangeFn={model.setGameLanguageFn}
			/>
		</div>
	);
};
