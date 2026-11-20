import { GameMenuPanel } from "~/game-menu/ui/GameMenuPanel";
import { useState } from "react";
import { match } from "ts-pattern";
import { useGameMenuSettingsController } from "~/game-menu/ui/useGameMenuSettingsController";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { SettingsPanel } from "~/application-settings/ui/SettingsPanel";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { SettingsGraphics } from "~/application-settings/ui/SettingsGraphics";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";
import { SettingsDev } from "~/application-settings/ui/SettingsDev";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { sectionLinkClassName } from "~/primitive/constant/sectionLinkClassName";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";

const sections = [
	"Game",
	"Graphics",
	"Sound",
	"Dev",
] as const;

/** Borrows the same preferences and exact paused Game without leaving the Board route. */
export const GameMenuSettings = (props: useGameMenuSettingsController.Props) => {
	const { translate } = useGameTranslation();
	const [section, setSectionFn] = useState<(typeof sections)[number]>("Game");
	const { developerMode, model, onCloseFn } = useGameMenuSettingsController(props);
	return (
		<GameMenuPanel
			dataUi="GameMenuSettings"
			disabled={model.blocked}
			onCloseFn={onCloseFn}
		>
			<ModelProvider model={model}>
				<SettingsPanel
					tabs={sections
						.filter((tab) => tab !== "Dev" || developerMode)
						.map((tab) => (
							<LinkButton
								key={tab}
								data-action={`open ${tab.toLowerCase()} settings`}
								className={sectionLinkClassName}
								disabled={model.blocked}
								onClick={() => setSectionFn(tab)}
								{...readDataUiFn({
									dataUi: "GameMenuSettingsTab",
									state: {
										selected: section === tab,
									},
								})}
							>
								{translate(tab)}
							</LinkButton>
						))}
				>
					{match(section)
						.with("Game", () => <SettingsGame />)
						.with("Graphics", () => <SettingsGraphics />)
						.with("Sound", () => <SettingsSound />)
						.with("Dev", () => <SettingsDev />)
						.exhaustive()}
				</SettingsPanel>
			</ModelProvider>
		</GameMenuPanel>
	);
};
