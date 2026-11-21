import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { BoardSurface } from "~/game-scene/ui/BoardSurface";
import { Canvas } from "~/primitive/ui/Canvas";
import { useNativeBoardController } from "~web/board-demo/ui/useNativeBoardController";

// Website demos allow gameplay controls without requesting audio playback.
const silentAudio: GameAudioControl = {
	playSfxEventFn: () => undefined,
};

/** Uses the exact Game shell, modal and Board, inside an application-styled document. */
export function NativeBoard(props: useNativeBoardController.Props) {
	const { hostRef, session } = useNativeBoardController(props);
	if (session === undefined)
		return (
			<div
				ref={hostRef}
				className="grid size-full place-items-center"
			>
				The world is waking up…
			</div>
		);
	return (
		<div
			ref={hostRef}
			className="relative size-full"
			data-ui="NativeBoard"
		>
			<GameAudioContext value={silentAudio}>
				<GameEngineProvider game={session.game}>
					<Canvas>
						<PlayableGameShell routePresentation="embedded">
							<BoardSurface
								edgePan={false}
								fitPadding={props.demo === "gameplay" ? undefined : 64}
							/>
						</PlayableGameShell>
					</Canvas>
				</GameEngineProvider>
			</GameAudioContext>
		</div>
	);
}
