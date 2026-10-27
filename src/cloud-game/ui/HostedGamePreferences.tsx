import { MenuStyle } from "~/ui/constant/MenuStyle";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ModelProvider } from "~/application-settings/ui/ModelProvider";
import { SettingsGame } from "~/application-settings/ui/SettingsGame";
import { SettingsSound } from "~/application-settings/ui/SettingsSound";
import { SettingsStatus } from "~/application-settings/ui/SettingsStatus";
import { LinkButton } from "~/ui/ui/LinkButton";
import { ArrowLeft } from "lucide-react";
import { useHostedGameSettingsModel } from "~/cloud-game/ui/useHostedGameSettingsModel";
/** Browser navigation and frame surround the same settings model and preference bodies as desktop. */
export const HostedGamePreferences = () => {
	const { translate } = useGameTranslation();

	const model = useHostedGameSettingsModel();
	return (
		<ModelProvider model={model}>
			<main
				className="grid size-full items-center justify-items-end overflow-hidden bg-canvas p-6 text-foreground"
				data-ui="HostedGamePreferences"
			>
				<section
					className={`${MenuStyle.panel} grid max-h-full w-[32rem] gap-6 overflow-y-auto overscroll-y-contain p-6`}
				>
					<h1 className="text-xl font-semibold">{translate("Settings")}</h1>
					<SettingsSound />
					<section className="grid gap-2">
						<h2 className="text-sm font-semibold text-muted">{translate("Game")}</h2>
						<SettingsGame />
					</section>
					<SettingsStatus />
					<LinkButton
						data-action="return to game"
						className={MenuStyle.action}
						disabled={model.blocked}
						onClick={model.goBackFn}
					>
						<ArrowLeft className="size-4" />
						{translate("Back to game")}
					</LinkButton>
				</section>
			</main>
		</ModelProvider>
	);
};
