import { createMemoryHistory } from "@tanstack/react-router";
import { Effect } from "effect";

import { mountEditorFx } from "~/editor-entry/ui/mountEditorFx";
import { createBrowserEditorHostFx } from "../fx/createBrowserEditorHostFx";

/** Caller Scope owns the actual Editor view; its document owns the single installed memory host. */
export const mountBrowserEditorFx = Effect.fn("mountBrowserEditorFx")(function* (
	element: HTMLElement,
) {
	const host = yield* createBrowserEditorHostFx();
	const stopCameraWheelFn = (event: WheelEvent) => {
		if (
			event.target instanceof Element &&
			event.target.closest('[data-ui="PixiBoardSurface"]') !== null
		)
			event.stopPropagation();
	};
	yield* Effect.acquireRelease(
		Effect.sync(() =>
			element.addEventListener("wheel", stopCameraWheelFn, {
				capture: true,
				passive: true,
			}),
		),
		() =>
			Effect.sync(() =>
				element.removeEventListener("wheel", stopCameraWheelFn, {
					capture: true,
				}),
			),
	);
	return yield* mountEditorFx({
		element,
		history: createMemoryHistory({
			initialEntries: [
				`/editor/${encodeURIComponent(host.projectId)}/editor/items/list`,
			],
		}),
		translator: host.translator,
		navigation: {
			leaveFn: async () => window.location.reload(),
		},
	});
});
