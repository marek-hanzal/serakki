import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GameAudioContext } from "~/game-audio/context/GameAudioContext";
import type { GameAudioControl } from "~/game-audio/type/GameAudioControl";
import { PlayableGameShell } from "~/game-shell/ui/PlayableGameShell";
import { PixiBoardSurface } from "~/game-scene/ui/PixiBoardSurface";
import { Canvas } from "~/ui/ui/Canvas";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { useNativeBoardController } from "~/board-demo/ui/useNativeBoardController";

const translator = createTranslatorFn({
	translations: {},
});
// Website demos allow gameplay controls without requesting audio playback.
const silentAudio: GameAudioControl = {
	requestDetailMusicFn: () => undefined,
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
			className="size-full"
			data-ui="NativeBoard"
		>
			<TranslationContext value={translator}>
				<GameAudioContext value={silentAudio}>
					<GameEngineProvider game={session.game}>
						<Canvas>
							<PlayableGameShell routePresentation="embedded">
								<PixiBoardSurface />
							</PlayableGameShell>
						</Canvas>
					</GameEngineProvider>
				</GameAudioContext>
			</TranslationContext>
		</div>
	);
}
