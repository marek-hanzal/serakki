import { usePixiBoardSurfaceController } from "./usePixiBoardSurfaceController";

interface PixiBoardSurfaceProps extends usePixiBoardSurfaceController.Props {}

/**
 * Mounts the one Pixi-native Board scene into the React-owned game shell.
 *
 * Activation follows the live Item trigger through its command owner; this surface owns
 * only the scene mount and pointer/display lifetime.
 */
export const PixiBoardSurface = ({ edgePan, onRuntimeReadyFn, reveal }: PixiBoardSurfaceProps) => {
	const { hostRef, pending } = usePixiBoardSurfaceController({
		edgePan,
		onRuntimeReadyFn,
		reveal,
	});

	return (
		<div
			ref={hostRef}
			className="size-full min-h-0 min-w-0"
			data-ui="PixiBoardSurface"
			data-ui-cursor-scope={pending ? "wait" : undefined}
			onContextMenu={(event) => event.preventDefault()}
		/>
	);
};
