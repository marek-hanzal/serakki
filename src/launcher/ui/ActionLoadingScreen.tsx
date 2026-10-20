import { LauncherScene } from "~/launcher/ui/LauncherScene";
import { useActionLoadingProgress } from "~/launcher/ui/useActionLoadingProgress";

const pendingProgressTransitionMs = 220;
const actionProgressViewTransitionName = "serakki-action-progress";

interface ActionLoadingScreenProps extends useActionLoadingProgress.Props {
	readonly label: string;
}

/** Presents one Action progress curve and keeps its terminal frame full until its owner settles. */
export const ActionLoadingScreen = ({ completed, durationMs, label }: ActionLoadingScreenProps) => {
	const progress = useActionLoadingProgress({
		completed,
		durationMs,
	});
	return (
		<LauncherScene
			compactHero
			cursor="wait"
			dataUi="ActionLoadingScreen"
			layout="fixed-hero"
		>
			<div
				className="flex w-[min(80cqw,28rem)] max-w-full flex-col items-center gap-3"
				data-ui="ActionLoadingScreenContent"
				style={{
					viewTransitionName: actionProgressViewTransitionName,
				}}
			>
				<div
					className="h-[clamp(0.375rem,1.25cqh,0.5rem)] w-full overflow-hidden rounded-full border border-line bg-surface-raised/60 shadow-inner"
					data-ui="ActionLoadingScreenProgress"
				>
					<div
						className="size-full origin-left rounded-full bg-accent transition-transform ease-out"
						data-ui="ActionLoadingScreenProgressFill"
						style={{
							transform: `scaleX(${progress / 100})`,
							transitionDuration: `${pendingProgressTransitionMs}ms`,
						}}
					/>
				</div>
				<p
					className="text-center text-sm font-medium text-muted"
					data-ui="ActionLoadingScreenLabel"
				>
					{label}
				</p>
			</div>
		</LauncherScene>
	);
};
