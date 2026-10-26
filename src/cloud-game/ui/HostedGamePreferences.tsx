import { ModalStyle } from "~/ui/constant/ModalStyle";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";
import { SettingsStatus } from "~/application-settings/ui/SettingsStatus";
import { Button } from "~/ui/ui/Button";
import { useHostedGameSettingsModel } from "~/cloud-game/ui/useHostedGameSettingsModel";
/** Browser navigation and frame surround the same settings model and preference bodies as desktop. */
export const HostedGamePreferences = () => {
	const { translate } = useGameTranslation();

	const model = useHostedGameSettingsModel();
	return (
		<ModelProvider model={model}>
			<main
				className="grid size-full place-items-center bg-canvas text-foreground"
				data-ui="HostedGamePreferences"
			>
				<section
					className={`${ModalStyle.panel} grid w-[34rem] gap-6 p-[var(--ak-modal-padding)]`}
				>
					<h1 className="text-xl font-semibold">{translate("Settings")}</h1>
					<SettingsSound />
					<SettingsGame />
					<SettingsStatus />
					<Button
						data-action="return to game"
						disabled={model.blocked}
						onClick={model.goBackFn}
					>
						{translate("Back to game")}
					</Button>
				</section>
			</main>
		</ModelProvider>
	);
};
