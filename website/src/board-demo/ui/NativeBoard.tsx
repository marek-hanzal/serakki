import { Cause, Effect, Exit } from "effect";
import { useEffect, useRef, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { GameEngineProvider } from "~/game-presentation/ui/GameEngineProvider";
import { GameAudioContext, type GameAudioControl } from "~/game-audio/context/GameAudioContext";
import { PlayableGameShell } from "~/game-shell/ui/GameShell";
import { PixiBoardSurface } from "~/game-scene/ui/PixiBoardSurface";
import { Canvas } from "~/ui/ui/Canvas";
import { createTranslatorFn } from "~/translation/fn/createTranslatorFn";
import { TranslationContext } from "~/translation/ui/TranslationContext";
import { createDemoBoardFx } from "../fx/createDemoBoardFx";
import type { DemoGame } from "../../demo-game/fx/createDemoGameFx";
import type { WebsiteBoardSlot } from "../../playground/fn/readWebsiteTemplateFn";

const translator = createTranslatorFn({
	translations: {},
});
// Website demos allow gameplay controls without requesting audio playback.
const silentAudio: GameAudioControl = {
	requestDetailMusicFn: () => undefined,
	playSfxEventFn: () => undefined,
};

/** Uses the exact Game shell, modal and Board, inside an application-styled document. */
export function NativeBoard({ demo }: { readonly demo: WebsiteBoardSlot }) {
	const hostRef = useRef<HTMLDivElement>(null);
	const [session, setSessionFn] = useState<DemoGame>();
	const [failed, setFailedFn] = useState(false);
	useEffect(() => {
		const host = hostRef.current;
		if (host === null) return;
		const stopCameraWheelFn = (event: WheelEvent) => {
			if (
				event.target instanceof Element &&
				event.target.closest('[data-ui="PixiBoardSurface"]') !== null
			)
				event.stopPropagation();
		};
		host.addEventListener("wheel", stopCameraWheelFn, {
			capture: true,
			passive: true,
		});
		return () =>
			host.removeEventListener("wheel", stopCameraWheelFn, {
				capture: true,
			});
	}, [
		session,
	]);
	useEffect(() => {
		const controller = new AbortController();
		const failFn = (cause?: unknown) => {
			if (!controller.signal.aborted) {
				console.error("Demo Board failed.", cause);
				setFailedFn(true);
			}
		};
		void RendererRuntime.runPromiseExit(
			Effect.scoped(
				Effect.gen(function* () {
					const created = yield* Effect.acquireRelease(
						createDemoBoardFx({
							demo,
							onFailureFn: failFn,
						}),
						(board) => board.closeFx,
						{
							interruptible: true,
						},
					);
					setSessionFn(created);
					yield* Effect.never;
				}),
			),
			{
				signal: controller.signal,
			},
		).then((exit) => {
			if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause)) {
				if (controller.signal.aborted)
					console.error("Demo Board failed to close.", exit.cause);
				else failFn(exit.cause);
			}
		});
		return () => controller.abort();
	}, [
		demo,
	]);
	if (failed) throw new Error("Demo Board failed.");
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
