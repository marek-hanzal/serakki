import { GameMenuPanel } from "~/game-menu/ui/GameMenuPanel";
import { Effect, Option } from "effect";
import { useCallback, useMemo, useState } from "react";
import { match } from "ts-pattern";
import { DeveloperMode } from "~/renderer/service/DeveloperMode";
import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { useSettingsModel } from "~/settings/ui/useSettingsModel";
import { ModelProvider } from "~/settings/ui/ModelProvider";
import { SettingsPanel } from "~/settings/ui/SettingsPanel";
import { SettingsGame } from "~/settings/ui/SettingsGame";
import { SettingsGraphics } from "~/settings/ui/SettingsGraphics";
import { SettingsSound } from "~/settings/ui/SettingsSound";
import { SettingsDev } from "~/settings/ui/SettingsDev";
import { SettingsHardReset } from "~/settings/ui/SettingsHardReset";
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

/**
 * Borrows the same preferences and exact paused Game without leaving the Board route;
 * accepted commands remain with the shared settings model.
 */
export const GameMenuSettings = ({ onCloseFn }: { readonly onCloseFn: () => boolean }) => {
	const { translate } = useGameTranslation();
	const [section, setSectionFn] = useState<(typeof sections)[number]>("Game");
	const developerMode = Option.getOrElse(
		RendererRuntime.runSync(Effect.serviceOption(DeveloperMode)),
		() => false,
	);
	const onBackFx = useMemo(
		() => Effect.sync(onCloseFn),
		[
			onCloseFn,
		],
	);
	const model = useSettingsModel({
		onBackFx,
	});
	// The overlay focus owner keys its retained visit on this callback's identity.
	const closeFn = useCallback(() => {
		if (!model.blocked) model.goBackFn();
	}, [
		model.blocked,
		model.goBackFn,
	]);
	return (
		<GameMenuPanel
			dataUi="GameMenuSettings"
			disabled={model.blocked}
			onCloseFn={closeFn}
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
						.with("Dev", () => (
							<SettingsDev>
								<SettingsHardReset />
							</SettingsDev>
						))
						.exhaustive()}
				</SettingsPanel>
			</ModelProvider>
		</GameMenuPanel>
	);
};
