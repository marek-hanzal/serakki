import { Button } from "~/ui/ui/Button";
import { useGameFailureController } from "./useGameFailureController";

interface GameFailureProps extends useGameFailureController.Props {}

export const GameFailure = (props: GameFailureProps) => {
	const { blocked, navigationError, reloadFn, returnToMyFn } = useGameFailureController(props);
	const { error } = props;
	return (
		<main
			className="grid size-full place-items-center bg-canvas text-foreground"
			data-ui="HostedGameFailure"
		>
			<section className="grid w-[34rem] gap-4 rounded-2xl border border-line bg-modal p-6">
				<h1 className="text-xl font-semibold">This game could not continue</h1>
				<p className="text-sm text-muted">
					{error instanceof Error ? error.message : String(error)}
				</p>
				<Button
					data-action="reload game"
					disabled={blocked}
					onClick={reloadFn}
				>
					Reload game
				</Button>
				<Button
					data-action="return to hub"
					disabled={blocked}
					onClick={returnToMyFn}
				>
					Return to Hub
				</Button>
				{navigationError !== undefined && (
					<p
						className="text-sm text-danger"
						data-ui="GameFailureNavigationError"
					>
						{navigationError}
					</p>
				)}
			</section>
		</main>
	);
};
