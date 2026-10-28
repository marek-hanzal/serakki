import { Effect } from "effect";

import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";

const readResolvedCssColorFx = Effect.fnUntraced(function* (
	probe: HTMLElement,
	context: CanvasRenderingContext2D,
	property: string,
) {
	probe.style.color = `var(${property})`;
	const value = getComputedStyle(probe).color;
	context.clearRect(0, 0, 1, 1);
	context.fillStyle = value;
	context.fillRect(0, 0, 1, 1);
	const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;
	return ((red ?? 0) << 16) | ((green ?? 0) << 8) | (blue ?? 0);
});

/** Resolves the active semantic colors for native Pixi drawing. */
export const readScenePaletteFx = Effect.fn("readScenePaletteFx")((host: HTMLElement) =>
	Effect.gen(function* (): Effect.fn.Return<PixiScenePalette> {
		const probe = document.createElement("span");
		probe.style.display = "none";
		const canvas = document.createElement("canvas");
		canvas.width = 1;
		canvas.height = 1;
		const context = canvas.getContext("2d", {
			willReadFrequently: true,
		});
		if (context === null) throw new Error("Pixi CSS color resolver has no Canvas 2D context.");
		host.append(probe);
		return yield* Effect.gen(function* () {
			return {
				accent: yield* readResolvedCssColorFx(probe, context, "--ak-accent"),
				danger: yield* readResolvedCssColorFx(probe, context, "--ak-danger"),
				foreground: yield* readResolvedCssColorFx(probe, context, "--ak-foreground"),
				gridA: yield* readResolvedCssColorFx(
					probe,
					context,
					"--ak-tile-grid-slot-surface-a",
				),
				gridB: yield* readResolvedCssColorFx(
					probe,
					context,
					"--ak-tile-grid-slot-surface-b",
				),
				line: yield* readResolvedCssColorFx(probe, context, "--ak-line"),
				overlay: yield* readResolvedCssColorFx(probe, context, "--ak-overlay"),
				overlayForeground: yield* readResolvedCssColorFx(
					probe,
					context,
					"--ak-overlay-foreground",
				),
				success: yield* readResolvedCssColorFx(probe, context, "--ak-success"),
				shadow: yield* readResolvedCssColorFx(probe, context, "--ak-tile-shadow-color"),
				nightShadow: yield* readResolvedCssColorFx(
					probe,
					context,
					"--ak-tile-shadow-night-color",
				),
				surface: yield* readResolvedCssColorFx(probe, context, "--ak-surface"),
			};
		}).pipe(Effect.ensuring(Effect.sync(() => probe.remove())));
	}),
);
