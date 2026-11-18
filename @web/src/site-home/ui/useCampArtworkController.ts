import { useEffect, useRef, useState, type RefObject } from "react";
import { animate, useMotionValue, type MotionValue } from "motion/react";
import { Cause, Effect, Exit } from "effect";
import { readWebsiteImageSourceFn } from "~web/site-playground/fn/readWebsiteImageSourceFn";
import { watchCampLightingFx } from "~web/site-home/fx/watchCampLightingFx";

export namespace useCampArtworkController {
	export interface Output {
		readonly dayRef: RefObject<HTMLImageElement | null>;
		readonly nightRef: RefObject<HTMLImageElement | null>;
		readonly daytime: boolean;
		readonly nightLoaded: boolean;
		readonly nightOpacity: MotionValue<number>;
	}
}

/** Owns decoded lighting layers and visible-document clock subscription. */
export function useCampArtworkController(): useCampArtworkController.Output {
	const dayRef = useRef<HTMLImageElement>(null);
	const nightRef = useRef<HTMLImageElement>(null);
	const [daytime, setDaytime] = useState(true);
	const [nightLoaded, setNightLoaded] = useState(false);
	const nightOpacity = useMotionValue(0);
	useEffect(() => {
		const animation = animate(nightOpacity, daytime ? 0 : 1, {
			duration: 0.8,
			ease: "easeInOut",
		});
		return () => animation.stop();
	}, [
		daytime,
		nightOpacity,
	]);
	useEffect(() => {
		let active: AbortController | undefined;
		let revision = 0;
		let disposed = false;
		const syncFn = () => {
			active?.abort();
			revision += 1;
			if (document.visibilityState !== "visible") return;
			const controller = new AbortController();
			active = controller;
			void Effect.runPromiseExit(
				watchCampLightingFx({
					onDaytimeFn: (day) => {
						const request = ++revision;
						const image = day ? dayRef.current : (nightRef.current ?? new Image());
						if (!day && nightRef.current === null && image !== null)
							image.src = readWebsiteImageSourceFn("world-lit-base-camp");
						// A newer visibility/clock read retires pending decoding before it can publish.
						void image?.decode().then(
							() => {
								if (disposed || controller.signal.aborted || revision !== request)
									return;
								if (!day) setNightLoaded(true);
								setDaytime(day);
							},
							(cause) => {
								if (!disposed && !controller.signal.aborted && revision === request)
									console.error("Camp artwork failed to load.", cause);
							},
						);
					},
				}),
				{
					signal: controller.signal,
				},
			).then((exit) => {
				if (Exit.isFailure(exit) && !Cause.hasInterruptsOnly(exit.cause))
					console.error("Camp lighting failed.", exit.cause);
			});
		};
		syncFn();
		document.addEventListener("visibilitychange", syncFn);
		window.addEventListener("focus", syncFn);
		return () => {
			disposed = true;
			revision += 1;
			active?.abort();
			document.removeEventListener("visibilitychange", syncFn);
			window.removeEventListener("focus", syncFn);
		};
	}, []);
	return {
		dayRef,
		nightRef,
		daytime,
		nightLoaded,
		nightOpacity,
	};
}
