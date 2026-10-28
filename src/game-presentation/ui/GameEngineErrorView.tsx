import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { useGameEngineErrorController } from "./useGameEngineErrorController";

interface GameEngineErrorViewProps extends useGameEngineErrorController.Props {}

/** Presents one bootstrap failure with an explicit safe exit instead of replaying the same load. */
export const GameEngineErrorView = ({ error, packageId }: GameEngineErrorViewProps) => {
	const { translate } = useGameTranslation();

	const controller = useGameEngineErrorController({
		error,
		packageId,
	});
	if (!(error instanceof GameSaveBootstrapError) || controller.failedPackageId === null) {
		return (
			<ActionErrorPage
				description={translate("The selected game could not be started.")}
				error={error}
				title={translate("Game failed to load")}
			>
				<PrimaryButtonLink
					data-action="exit to main menu"
					disabled={controller.blocked}
					onClick={(event) => {
						if (!controller.canExitFn()) event.preventDefault();
					}}
					to={
						controller.failedPackageId === null
							? "/desktop/main-menu"
							: "/desktop/action/discard-failed-game"
					}
					search={
						controller.failedPackageId === null
							? {}
							: {
									packageId: controller.failedPackageId,
								}
					}
					preload={false}
					replace
				>
					{translate("Exit to Main Menu")}
				</PrimaryButtonLink>
			</ActionErrorPage>
		);
	}

	return (
		<ActionErrorPage
			description={translate(
				"This save is incompatible or damaged. Deleting it will permanently erase your progress and return you to the Main Menu.",
			)}
			error={error.cause}
			title={translate("Saved game could not be restored")}
		>
			<PrimaryButtonLink
				data-action="clear failed save and exit"
				disabled={controller.blocked}
				onClick={(event) => {
					if (!controller.canExitFn()) event.preventDefault();
				}}
				to="/desktop/action/recover-game-save"
				search={{
					packageId: controller.failedPackageId,
				}}
				preload={false}
				replace
			>
				{translate("Delete save and exit")}
			</PrimaryButtonLink>
		</ActionErrorPage>
	);
};
