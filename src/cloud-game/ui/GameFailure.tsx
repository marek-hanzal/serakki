import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { FailureScreen } from "~/ui/ui/FailureScreen";
import { useGameFailureController } from "./useGameFailureController";

interface GameFailureProps extends useGameFailureController.Props {}

export const GameFailure = (props: GameFailureProps) => {
	const { blocked, navigationError, reloadFn, returnToMyFn } = useGameFailureController(props);
	return (
		<FailureScreen
			dataUi="HostedGameFailure"
			title="This game could not continue"
			description="An unexpected error stopped this session. Reload the game to try again, or return to your collection."
			action={
				<div className="grid justify-items-center gap-4">
					<div className="flex flex-wrap justify-center gap-3">
						<PrimaryButton
							data-action="reload game"
							disabled={blocked}
							onClick={reloadFn}
						>
							Reload game
						</PrimaryButton>
						<PrimaryButton
							data-action="return to hub"
							disabled={blocked}
							onClick={returnToMyFn}
						>
							Return to Hub
						</PrimaryButton>
					</div>
					{navigationError !== undefined && (
						<p
							className="text-sm text-muted"
							data-ui="GameFailureNavigationError"
						>
							That didn't work. Please try again.
						</p>
					)}
				</div>
			}
		/>
	);
};
