import { useModelContext } from "~/settings/ui/useModelContext";
import { usePlayerSettings } from "~/settings/ui/usePlayerSettings";
import { GameLanguageOptions } from "~/game-language/constant/GameLanguageOptions";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { Select } from "~/primitive/ui/Select";

export const SettingsLanguage = () => {
	const model = useModelContext();
	const player = usePlayerSettings();
	const { translate } = useGameTranslation();
	return (
		<div
			className="ak-list-row flex items-center justify-between gap-4 px-4 py-3"
			data-ui="SettingsLanguage"
		>
			<span className="text-sm font-semibold text-foreground">{translate("Language")}</span>
			<Select
				actionLabel="language"
				label={translate("Language")}
				size="control"
				disabled={model.blocked}
				options={GameLanguageOptions}
				value={player.gameLanguage}
				onChangeFn={player.setGameLanguageFn}
			/>
		</div>
	);
};
