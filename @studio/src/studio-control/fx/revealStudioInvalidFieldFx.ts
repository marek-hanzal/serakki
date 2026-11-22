import { Effect } from "effect";

import { focusStudioFieldFx } from "~studio/studio-control/fx/focusStudioFieldFx";

const invalidFieldSelector =
	"input[data-ui-invalid='true'], textarea[data-ui-invalid='true'], button[data-ui-invalid='true'], [data-ui-invalid='true'] input, [data-ui-invalid='true'] textarea, [data-ui-invalid='true'] button";

export namespace revealStudioInvalidFieldFx {
	export interface Props {
		/** The form's live rendered section root. */
		readonly readRootFn: () => HTMLElement | null;
		/** Whether this root still shows the failed Save's destination and that Save attempt still owns the reveal. */
		readonly isCurrentFn: (root: HTMLElement) => boolean;
	}
}

/**
 * Focuses the first invalid field of a failed Save's rendered destination one frame later, after
 * the destination has painted. Focus belongs to that exact root and validation, never a successor.
 */
export const revealStudioInvalidFieldFx = Effect.fn("revealStudioInvalidFieldFx")(function* ({
	readRootFn,
	isCurrentFn,
}: revealStudioInvalidFieldFx.Props) {
	const root = readRootFn();
	if (root === null || !isCurrentFn(root)) return;
	const field = root.querySelector<HTMLElement>(invalidFieldSelector);
	if (field === null) return;
	yield* Effect.callback<void>((resumeFn) => {
		const frameId = window.requestAnimationFrame(() => resumeFn(Effect.void));
		return Effect.sync(() => window.cancelAnimationFrame(frameId));
	});
	if (
		readRootFn() !== root ||
		!isCurrentFn(root) ||
		field.closest("[data-ui-invalid='true']") === null
	)
		return;
	yield* focusStudioFieldFx({
		root,
		field,
	});
});
