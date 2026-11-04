import { useBoardSurfaceController } from "./useBoardSurfaceController";

interface BoardSurfaceProps extends useBoardSurfaceController.Props {}

/**
 * Mounts the one Three.js Board scene into the React-owned game shell.
 *
 * Activation follows the live Item trigger through its command owner; this surface owns
 * only the scene mount and pointer/display lifetime.
 */
export const BoardSurface = ({ edgePan, onRuntimeReadyFn, reveal }: BoardSurfaceProps) => {
	const { hostRef, pending } = useBoardSurfaceController({
		edgePan,
		onRuntimeReadyFn,
		reveal,
	});

	return (
		<div
			ref={hostRef}
			className="size-full min-h-0 min-w-0"
			data-ui="BoardSurface"
			data-ui-cursor-scope={pending ? "wait" : undefined}
			onContextMenu={(event) => event.preventDefault()}
		/>
	);
};
