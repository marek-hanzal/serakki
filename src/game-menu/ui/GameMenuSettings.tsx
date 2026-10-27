import { GameMenuPanel } from "~/game-menu/ui/GameMenuPanel";
import { Effect, Option } from "effect";
import { useMemo, useState } from "react";
import { match } from "ts-pattern";
import type { Game } from "~/installed-game/type/Game";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { DeveloperMode } from "~/application-runtime/service/DeveloperMode";
import { useSettingsModel } from "~/application-settings/ui/useSettingsModel";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { SettingsPanel } from "~/application-settings/ui/SettingsPanel";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";
import { SettingsDev } from "~/application-settings/ui/SettingsDev";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { LinkButton } from "~/ui/ui/LinkButton";
import { sectionLinkClassName } from "~/ui/constant/sectionLinkClassName";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";

const sections = [
	"Game",
	"Sound",
	"Dev",
] as const;

/** Borrows the same preferences and exact paused Game without leaving the Board route. */
export const GameMenuSettings = ({
	game,
	onCloseFn,
}: {
	readonly game: Game;
	readonly onCloseFn: () => boolean;
}) => {
	const { translate } = useGameTranslation();
	const [section, setSectionFn] = useState<(typeof sections)[number]>("Game");
	const developerMode = Option.getOrElse(
		RendererRuntime.runSync(Effect.serviceOption(DeveloperMode)),
		() => false,
	);
	const onBackFx = useMemo(
		() => Effect.sync(onCloseFn).pipe(Effect.asVoid),
		[
			onCloseFn,
		],
	);
	const model = useSettingsModel({
		game,
		onBackFx,
	});
	return (
		<GameMenuPanel
			dataUi="GameMenuSettings"
			onCloseFn={() => {
				if (!model.blocked) model.goBackFn();
			}}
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
						.with("Sound", () => <SettingsSound />)
						.with("Dev", () => <SettingsDev />)
						.exhaustive()}
				</SettingsPanel>
			</ModelProvider>
		</GameMenuPanel>
	);
};
