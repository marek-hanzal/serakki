import { usePixiBoardSurfaceController } from "./usePixiBoardSurfaceController";

interface PixiBoardSurfaceProps extends usePixiBoardSurfaceController.Props {}

/**
 * Mounts the one Pixi-native Board scene into the React-owned game shell.
 *
 * Left click opens Item Detail. Shift+left or middle click admits the effective Default line,
 * while Ctrl+left fills its queue; unavailable actions fall back to Detail. Queue playback
 * owns Autofill and start; the scene owns pointer and display lifecycle.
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
