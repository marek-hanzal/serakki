import { LoaderCircle } from "lucide-react";
import { useBoardSurfaceController } from "./useBoardSurfaceController";

interface BoardSurfaceProps extends useBoardSurfaceController.Props {}

/**
 * Mounts the one Three.js Board scene into the React-owned game shell.
 *
 * Activation follows the live Item trigger through its command owner; this surface owns
 * only the scene mount and pointer/display lifetime.
 */
export const BoardSurface = ({
	canRemoveItemsFn,
	edgePan,
	fitPadding,
	onRuntimeReadyFn,
	reveal,
}: BoardSurfaceProps) => {
	const { hostRef, pending } = useBoardSurfaceController({
		canRemoveItemsFn,
		edgePan,
		fitPadding,
		onRuntimeReadyFn,
		reveal,
	});

	return (
		<div className="relative size-full min-h-0 min-w-0">
			<div
				ref={hostRef}
				className="peer size-full min-h-0 min-w-0"
				data-ui="BoardSurface"
				data-ui-cursor-scope={pending ? "wait" : undefined}
				onContextMenu={(event) => event.preventDefault()}
			/>
			<LoaderCircle
				className="pointer-events-none absolute inset-0 z-10 m-auto hidden size-8 animate-spin text-accent peer-data-[ui-board-transition=true]:block"
				data-ui="BoardTransitionSpinner"
			/>
		</div>
	);
};
