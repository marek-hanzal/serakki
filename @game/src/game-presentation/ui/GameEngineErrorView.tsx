import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { useGameEngineErrorController } from "./useGameEngineErrorController";

interface GameEngineErrorViewProps extends useGameEngineErrorController.Props {}

/** Presents one bootstrap failure with an explicit safe exit instead of replaying the same load. */
export const GameEngineErrorView = ({ error, packageId }: GameEngineErrorViewProps) => {
	const { translate } = useGameTranslation();

	const controller = useGameEngineErrorController({
		error,
		packageId,
	});
	const { failedPackageId } = controller;
	const recoverSave = error instanceof GameSaveBootstrapError && failedPackageId !== null;
	const failedGameRoute = recoverSave
		? "/action/recover-game-save"
		: "/action/discard-failed-game";
	return (
		<ActionErrorPage
			description={translate(
				recoverSave
					? "This save is incompatible or damaged. Deleting it will permanently erase your progress and return you to the Main Menu."
					: "The selected game could not be started.",
			)}
			title={translate(
				recoverSave ? "Saved game could not be restored" : "Game failed to load",
			)}
		>
			<PrimaryButtonLink
				data-action={recoverSave ? "clear failed save and exit" : "exit to main menu"}
				disabled={controller.blocked}
				onClick={(event) => {
					if (!controller.canExitFn()) event.preventDefault();
				}}
				to={failedPackageId === null ? "/main-menu" : failedGameRoute}
				search={
					failedPackageId === null
						? {}
						: {
								packageId: failedPackageId,
							}
				}
				preload={false}
				replace
			>
				{translate(recoverSave ? "Delete save and exit" : "Exit to Main Menu")}
			</PrimaryButtonLink>
		</ActionErrorPage>
	);
};
