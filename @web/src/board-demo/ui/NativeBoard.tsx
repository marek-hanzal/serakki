import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useCallback, useRef, useState } from "react";
import { Effect } from "effect";
import { StudioBoardTimeControl } from "~studio/studio-board/ui/StudioBoardTimeControl";
import { useCheatsModel } from "~/game-cheat/ui/useCheatsModel";
import { useGameStatusSelector } from "~/game-presentation/ui/useGameStatusSelector";
import { requestGameWorkerFx } from "~/game-worker/fx/requestGameWorkerFx";
import type { GameEngine } from "~/playable-game/type/GameEngine";
import type { GameTimeSchema } from "~/game-time/schema/GameTimeSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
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

const readTimeFn = (status: GameWorkerProtocolSchema.Session) => Math.floor(status.worldTime);

/** Development preview reuses the canonical clock command and its existing settlement owner. */
function DemoBoardClock({
	game,
	tilt,
	onTiltFn,
}: {
	readonly game: GameEngine;
	readonly tilt: number;
	readonly onTiltFn: (degrees: number) => void;
}) {
	const time = useGameStatusSelector(game, readTimeFn);
	const cheats = useCheatsModel(game);
	const changeTimeFn = useCallback(
		(next: GameTimeSchema.Type) => {
			cheats.requestControlFn(
				requestGameWorkerFx({
					game,
					request: {
						op: "cheat.setWorldTime",
						payload: {
							time: next,
						},
					},
				}).pipe(Effect.asVoid, Effect.uninterruptible),
			);
		},
		[
			game,
			cheats.requestControlFn,
		],
	);
	return (
		<div
			className="absolute left-4 top-4 z-50 rounded-lg bg-surface p-2"
			data-ui="DemoBoardClock"
		>
			<StudioBoardTimeControl
				disabled={cheats.blocked}
				time={time}
				onChangeFn={changeTimeFn}
			/>
			<label className="mt-2 grid gap-2 px-2 text-sm text-foreground">
				<span>PBR arc tilt: {tilt}°</span>
				<input
					type="range"
					min={0}
					max={180}
					step={1}
					value={tilt}
					data-ui="DemoBoardArcTilt"
					className="w-64 accent-accent"
					onChange={(event) => onTiltFn(event.currentTarget.valueAsNumber)}
				/>
				<span className="text-xs text-muted">90° vertical · below 90° toward you</span>
			</label>
		</div>
	);
}

/** Uses the exact Game shell, modal and Board, inside an application-styled document. */
export function NativeBoard(props: useNativeBoardController.Props) {
	const { hostRef, session } = useNativeBoardController(props);
	const runtimeRef = useRef<MainRuntime | undefined>(undefined);
	const [tilt, setTiltFn] = useState(80);
	const runtimeReadyFn = useCallback((runtime: MainRuntime) => {
		runtimeRef.current = runtime;
		setTiltFn(80);
		return () => {
			if (runtimeRef.current === runtime) runtimeRef.current = undefined;
		};
	}, []);
	const changeTiltFn = (degrees: number) => {
		const runtime = runtimeRef.current;
		if (runtime === undefined) return;
		RendererRuntime.runSync(runtime.setCelestialMaterialArcTiltFx(degrees));
		setTiltFn(degrees);
	};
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
					{props.clockPreview ? (
						<DemoBoardClock
							game={session.game}
							tilt={tilt}
							onTiltFn={changeTiltFn}
						/>
					) : null}
					<Canvas>
						<PlayableGameShell routePresentation="embedded">
							<BoardSurface
								edgePan={false}
								onRuntimeReadyFn={props.clockPreview ? runtimeReadyFn : undefined}
								fitPadding={props.demo === "gameplay" ? undefined : 64}
							/>
						</PlayableGameShell>
					</Canvas>
				</GameEngineProvider>
			</GameAudioContext>
		</div>
	);
}
