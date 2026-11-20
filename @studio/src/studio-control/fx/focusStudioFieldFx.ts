import { Effect } from "effect";

import { readTopOverlayFx } from "~/primitive/fx/readTopOverlayFx";

/** Callers own the focus request; native DOM and the current foreground own field usability. */
export const focusStudioFieldFx = ({
	root,
	field,
}: {
	readonly root: HTMLElement;
	readonly field: HTMLElement;
}) =>
	Effect.gen(function* () {
		if ((yield* readTopOverlayFx(root.ownerDocument)) !== undefined) return;
		yield* Effect.sync(() => {
			if (
				!field.isConnected ||
				!root.contains(field) ||
				field.matches(":disabled") ||
				field.closest("[hidden], [inert]") !== null
			)
				return;
			field.focus();
		});
	});
