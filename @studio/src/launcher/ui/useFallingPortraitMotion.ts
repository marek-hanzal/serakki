import { useAnimationControls } from "motion/react";
import { Effect, Fiber, Random } from "effect";
import { type RefObject, useLayoutEffect, useState } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";

interface FallingPortraitAppearance {
	readonly blurPx: number;
	readonly portraitUrl: string;
	readonly sizePx: number;
	readonly zIndex: number;
}

export namespace useFallingPortraitMotion {
	export interface Props {
		readonly active: boolean;
		readonly containerRef: RefObject<HTMLDivElement | null>;
		readonly initialDelayMs: number;
		readonly portraitUrls: readonly string[];
	}
}

/** Owns one portrait trajectory; retirement interrupts every wait and ignores late Motion completion. */
export const useFallingPortraitMotion = ({
	active,
	containerRef,
	initialDelayMs,
	portraitUrls,
}: useFallingPortraitMotion.Props) => {
	const controls = useAnimationControls();
	const [appearance, setAppearanceFn] = useState<FallingPortraitAppearance>({
		blurPx: 0,
		portraitUrl: portraitUrls[0] ?? "",
		sizePx: 64,
		zIndex: 1,
	});

	useLayoutEffect(() => {
		// Reset in the successor's mounted setup: Motion rejects set() after its own unmount cleanup.
		controls.set({
			opacity: 0,
		});
		if (!active || portraitUrls.length === 0) return;

		let disposed = false;

		const fiber = RendererRuntime.runFork(
			Effect.gen(function* () {
				yield* Effect.sleep(initialDelayMs);

				while (!disposed) {
					const container = containerRef.current;
					if (container === null) {
						yield* Effect.sleep(100);
						continue;
					}

					const bounds = container.getBoundingClientRect();
					const depth = yield* Random.next;
					const sizePx = Math.round(92 + depth * 164);
					const opacity = (yield* Random.nextBetween(0.36, 0.48)) + depth * 0.45;
					const durationSeconds = (yield* Random.nextBetween(8.5, 11.5)) - depth * 2.25;
					const cycleDurationSeconds = yield* Random.nextBetween(11.5, 13.5);
					const startX = yield* Random.nextBetween(
						-sizePx * 0.15,
						Math.max(0, bounds.width - sizePx * 0.85),
					);
					const endX = Math.min(
						Math.max(startX + (yield* Random.nextBetween(-90, 90)), -sizePx * 0.25),
						bounds.width - sizePx * 0.75,
					);
					const startRotation = yield* Random.nextBetween(-28, 28);
					const endRotation = startRotation + (yield* Random.nextBetween(-190, 190));

					const portraitUrl =
						portraitUrls[Math.floor((yield* Random.next) * portraitUrls.length)] ?? "";
					if (disposed) return;
					setAppearanceFn({
						blurPx: (1 - depth) * 1.1,
						portraitUrl,
						sizePx,
						zIndex: 1 + Math.round(depth * 8),
					});
					controls.set({
						opacity: 0,
						rotate: startRotation,
						x: startX,
						y: -sizePx - 20,
					});

					yield* Effect.promise(() =>
						controls.start({
							opacity: [
								0,
								opacity,
								opacity,
								0,
							],
							rotate: endRotation,
							x: endX,
							y: bounds.height + sizePx + 20,
							transition: {
								duration: durationSeconds,
								ease: "linear",
								opacity: {
									duration: durationSeconds,
									ease: "linear",
									times: [
										0,
										0.08,
										0.88,
										1,
									],
								},
							},
						}),
					);

					if (disposed) return;
					yield* Effect.sleep(
						Math.max(0.9, cycleDurationSeconds - durationSeconds) * 1_000,
					);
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
		initialDelayMs,
		portraitUrls,
	]);

	return {
		appearance: {
			...appearance,
			portraitUrl: portraitUrls.includes(appearance.portraitUrl)
				? appearance.portraitUrl
				: (portraitUrls[0] ?? ""),
		},
		controls,
	};
};
