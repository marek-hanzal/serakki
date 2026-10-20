import { CriticalGameLifecycleError } from "~/playable-game/error/CriticalGameLifecycleError";
import { GameSaveBootstrapError } from "~/installed-game/error/GameSaveBootstrapError";
import { ActionErrorPage } from "~/launcher/ui/ActionErrorPage";
import { DangerButtonLink } from "~/ui/ui/DangerButtonLink";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { useGameEngineErrorController } from "./useGameEngineErrorController";

interface GameEngineErrorViewProps extends useGameEngineErrorController.Props {}

/** Presents one bootstrap failure with an explicit safe exit instead of replaying the same load. */
export const GameEngineErrorView = ({ error, packageId }: GameEngineErrorViewProps) => {
	const controller = useGameEngineErrorController({
		error,
		packageId,
	});
	if (error instanceof CriticalGameLifecycleError) throw error;
	if (!(error instanceof GameSaveBootstrapError)) {
		return (
			<ActionErrorPage
				description="The selected package could not create a playable Game Engine."
				error={error}
				title="Game failed to load"
			>
				<PrimaryButtonLink
					data-action="exit to main menu"
					disabled={controller.blocked}
					onClick={(event) => {
						if (!controller.canExitFn()) event.preventDefault();
					}}
					to="/desktop/action/discard-failed-game"
					search={{
						packageId,
					}}
					preload={false}
					replace
				>
					Exit to Main Menu
				</PrimaryButtonLink>
			</ActionErrorPage>
		);
	}

	return (
		<ActionErrorPage
			description="This package save is incompatible or corrupted. Cleaning it will permanently delete its progress and return to the Main Menu."
			error={error.cause}
			title="Saved game could not be restored"
		>
			<DangerButtonLink
				data-action="clear failed save and exit"
				disabled={controller.blocked}
				onClick={(event) => {
					if (!controller.canExitFn()) event.preventDefault();
				}}
				to="/desktop/action/recover-game-save"
				search={{
					packageId: error.saveKey.packageId,
				}}
				preload={false}
				replace
			>
				Clean &amp; Exit
			</DangerButtonLink>
		</ActionErrorPage>
	);
};
