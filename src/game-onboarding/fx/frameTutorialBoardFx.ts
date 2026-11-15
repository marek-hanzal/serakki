import { tileArtworkGroundAnchor } from "~/tile-rendering/constant/tileArtworkGroundAnchor";
import { tileArtworkScale } from "~/tile-rendering/constant/tileArtworkScale";
import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import { TutorialUid } from "~/game-onboarding/constant/TutorialUid";
import type { TutorialSpaceUid } from "~/game-onboarding/type/TutorialSpaceUid";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

interface Props {
	readonly runtime: MainRuntime;
	readonly spaceUid: TutorialSpaceUid;
}

/** Frames this practice canvas once when visible and focused; its Scope owns native retries. */
export const frameTutorialBoardFx = Effect.fn("frameTutorialBoardFx")(
	({ runtime, spaceUid }: Props) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let framed = false;
				const frameFn = () => {
					if (framed || !document.hasFocus() || document.hidden) return;
					const space = TutorialConfig.spaces.find((t) => t.uid === spaceUid);
					if (space === undefined) return;
					const layout = readMainLayoutFn({
						boardWidth: space.width,
						boardHeight: space.height,
					});
					const zoom =
						spaceUid === TutorialUid.space.puppy ||
						spaceUid === TutorialUid.space.puppyPlay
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
