import { useAnimationControls } from "motion/react";
import { Clock, Effect, Fiber, Random } from "effect";
import { type RefObject, useLayoutEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { AboutPortraitUrls } from "~/launcher/constant/AboutPortraitUrls";

const firstDelayRangeMs = {
	maximum: 90_000,
	minimum: 30_000,
} as const;

const repeatDelayRangeMs = {
	maximum: 150_000,
	minimum: 60_000,
} as const;

const jumpscareDurationSeconds = 2.4;

export namespace useAboutJumpscareMotion {
	export interface Props {
		readonly active: boolean;
		readonly containerRef: RefObject<HTMLDivElement | null>;
	}
}

/** Owns one apparition cycle; retirement interrupts its delay and rejects late Motion completion. */
export const useAboutJumpscareMotion = ({
	active,
	containerRef,
}: useAboutJumpscareMotion.Props) => {
	const controls = useAnimationControls();
	const [portraitUrl, setPortraitUrlFn] = useState<string>(AboutPortraitUrls[0]);

	useLayoutEffect(() => {
		// Motion is mounted here; cleanup only stops it because set() is invalid after Motion unmounts.
		controls.set({
			opacity: 0,
		});
		if (!active) return;

		let disposed = false;
		const fiber = RendererRuntime.runFork(
			Effect.gen(function* () {
				yield* Effect.sleep(
					yield* Random.nextBetween(firstDelayRangeMs.minimum, firstDelayRangeMs.maximum),
				);
				while (!disposed) {
					const container = containerRef.current;
					if (container === null) {
						yield* Effect.sleep(500);
						continue;
					}

					const startedAt = yield* Clock.currentTimeMillis;
					const bounds = container.getBoundingClientRect();
					const fullscreenScale =
						(Math.max(bounds.width, bounds.height) / 256) *
						(yield* Random.nextBetween(1.18, 1.42));
					const startRotation = yield* Random.nextBetween(-8, 8);

					const nextPortraitUrl =
						AboutPortraitUrls[
							Math.floor((yield* Random.next) * AboutPortraitUrls.length)
						] ?? AboutPortraitUrls[0];
					const endRotation = startRotation + (yield* Random.nextBetween(-5, 5));
					if (disposed) return;
					setPortraitUrlFn(nextPortraitUrl);
					controls.set({
						filter: "blur(14px)",
						opacity: 0,
						rotate: startRotation,
						scale: 0.15,
					});

					yield* Effect.promise(() =>
						controls.start({
							filter: [
								"blur(14px)",
								"blur(1px)",
								"blur(4px)",
								"blur(16px)",
							],
							opacity: [
								0,
								0.92,
								0.72,
								0,
							],
							rotate: endRotation,
							scale: [
								0.15,
								0.68,
								fullscreenScale * 0.78,
								fullscreenScale,
							],
							transition: {
								duration: jumpscareDurationSeconds,
								ease: [
									0.16,
									1,
									0.3,
									1,
								],
								times: [
									0,
									0.12,
									0.68,
									1,
								],
							},
						}),
					);

					if (disposed) return;

					const targetStartGapMs = yield* Random.nextBetween(
						repeatDelayRangeMs.minimum,
						repeatDelayRangeMs.maximum,
					);
					const elapsedMs = (yield* Clock.currentTimeMillis) - startedAt;
					yield* Effect.sleep(Math.max(0, targetStartGapMs - elapsedMs));
				}
			}),
		);

		return () => {
			disposed = true;
			controls.stop();
			RendererRuntime.runFork(Fiber.interrupt(fiber));
		};
	}, [
		active,
		containerRef,
		controls,
	]);

	return {
		controls,
		portraitUrl,
	};
};
