import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";
import { Effect } from "effect";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

export namespace frameTutorialBoardFx {
	export interface Props {
		readonly runtime: MainRuntime;
		readonly space: Pick<GameConfigSchema.Type["spaces"][number], "width" | "height">;
		/** `fill` covers the canvas with the Board; `overview` keeps the whole Board in view. */
		readonly framing: "fill" | "overview";
	}
}

/** Frames this practice canvas once when visible and focused; its Scope owns native retries. */
export const frameTutorialBoardFx = Effect.fn("frameTutorialBoardFx")(
	({ runtime, space, framing }: frameTutorialBoardFx.Props) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let framed = false;
				const frameFn = () => {
					if (framed || !document.hasFocus() || document.hidden) return;
					const layout = readMainLayoutFn({
						boardWidth: space.width,
						boardHeight: space.height,
					});
					const zoom =
						framing === "fill"
							? Math.max(
									runtime.canvas.clientWidth / layout.width,
									runtime.canvas.clientHeight / layout.height,
								)
							: 0.2;
					const detail = {
						kind: "pose",
						// Center the upright image planes including their common ground anchor.
						x:
							0.5 +
							(tileArtworkGroundAnchor - 0.5 - Math.SQRT1_2 * tileArtworkScale) /
								layout.columns,
						y:
							0.5 +
							(tileArtworkGroundAnchor - 0.5 - Math.SQRT1_2 * tileArtworkScale) /
								layout.rows,
						zoom,
					} satisfies CameraEvent.Detail;
					runtime.canvas.dispatchEvent(
						new CustomEvent(CameraEvent, {
							detail,
						}),
					);
					framed = true;
				};
				frameFn();
				window.addEventListener("focus", frameFn);
				document.addEventListener("visibilitychange", frameFn);
				runtime.canvas.addEventListener("pointerenter", frameFn);
				return () => {
					window.removeEventListener("focus", frameFn);
					document.removeEventListener("visibilitychange", frameFn);
					runtime.canvas.removeEventListener("pointerenter", frameFn);
				};
			}),
			(unsubscribeFn) => Effect.sync(unsubscribeFn),
		).pipe(Effect.asVoid),
);
