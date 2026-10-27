import { Effect } from "effect";
import { TutorialConfig } from "~/game-onboarding/constant/TutorialConfig";
import type { TutorialTemplateUid } from "~/game-onboarding/type/TutorialTemplateUid";
import { CameraEvent } from "~/game-scene/constant/CameraEvent";
import { readMainLayoutFn } from "~/game-scene/fn/readMainLayoutFn";
import type { MainRuntime } from "~/game-scene/service/MainRuntime";

interface Props {
	readonly runtime: MainRuntime;
	readonly templateUid: TutorialTemplateUid;
}

/** Frames this practice canvas once when visible and focused; its Scope owns native retries. */
export const frameTutorialBoardFx = Effect.fn("frameTutorialBoardFx")(
	({ runtime, templateUid }: Props) =>
		Effect.acquireRelease(
			Effect.sync(() => {
				let framed = false;
				const frameFn = () => {
					if (framed || !document.hasFocus() || document.hidden) return;
					const template = TutorialConfig.templates.find((t) => t.uid === templateUid);
					if (template === undefined) return;
					const layout = readMainLayoutFn({
						boardWidth: template.width,
						boardHeight: template.height,
					});
					const zoom =
						templateUid === "puppy-example" || templateUid === "puppy-play-example"
							? Math.max(
									runtime.canvas.clientWidth / layout.width,
									runtime.canvas.clientHeight / layout.height,
								)
							: 0.2;
					const detail = {
						kind: "pose",
						x: 0.5,
						y: 0.5,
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
