import { Effect } from "effect";
import { useLayoutEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { flushSync } from "react-dom";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { BoardCaptureFrameEvent } from "~/game-scene/constant/BoardCaptureFrameEvent";
import type { GamePresentation } from "~/playable-game/type/GamePresentation";

export namespace useGamePresentationRetirement {
	export interface Props {
		readonly presentation: GamePresentation;
	}
	export interface Output {
		readonly sourceRef: RefObject<HTMLDivElement | null>;
		readonly stillRef: RefObject<HTMLDivElement | null>;
		readonly retired: boolean;
		readonly showStill: boolean;
	}
}

/** Keeps one canvas-only paint receipt until exact reader retirement joins, without cloning UI or retaining media. */
export const useGamePresentationRetirement = ({
	presentation,
}: useGamePresentationRetirement.Props): useGamePresentationRetirement.Output => {
	const sourceRef = useRef<HTMLDivElement>(null);
	const stillRef = useRef<HTMLDivElement>(null);
	const [showStill, setShowStillFn] = useState(false);
	useLayoutEffect(() => {
		const unregisterFn = RendererRuntime.runSync(
			presentation.registerFx(
				Effect.sync(() => {
					if (document.hidden) return;
					const source = sourceRef.current?.querySelector("canvas");
					const destination = stillRef.current;
					if (source === undefined || source === null || destination === null) return;
					try {
						source.dispatchEvent(new Event(BoardCaptureFrameEvent));
						const still = document.createElement("canvas");
						still.width = source.width;
						still.height = source.height;
						still.className = "block size-full";
						const style = getComputedStyle(source);
						const hostOpacity =
							source.parentElement === null
								? 1
								: Number(getComputedStyle(source.parentElement).opacity);
						// Room fades belong to the host; retirement keeps those exact visible pixels dark.
						still.style.opacity = String(Number(style.opacity) * hostOpacity);
						still.style.filter = style.filter;
						still.getContext("2d")?.drawImage(source, 0, 0);
						destination.replaceChildren(still);
						// Publish the completed bitmap before scene teardown can remove its live canvas.
						flushSync(() => setShowStillFn(true));
					} catch {
						// A visual still never gates save, reset or native shutdown.
					}
				}),
			),
		);
		return () => unregisterFn?.();
	}, [
		presentation,
	]);
	const retired = useSyncExternalStore(
		presentation.subscribeFn,
		presentation.isRetirementCompleteFn,
		presentation.isRetirementCompleteFn,
	);
	return {
		sourceRef,
		stillRef,
		retired,
		showStill,
	};
};
