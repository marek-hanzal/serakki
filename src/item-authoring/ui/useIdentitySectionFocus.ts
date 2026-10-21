import { useLayoutEffect, useRef } from "react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { focusStudioFieldFx } from "~/studio-control/fx/focusStudioFieldFx";
import { useFormSession } from "~/item-authoring/ui/useFormSession";

/** One section mount may focus its unsubmitted Form; validation owns every later focus request. */
export const useIdentitySectionFocus = () => {
	const { form } = useFormSession();
	const rootRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		const root = rootRef.current;
		if (root === null || form.state.submissionAttempts !== 0) return;
		const field = root.querySelector<HTMLInputElement>('input[name="title"]');
		if (field !== null)
			RendererRuntime.runSync(
				focusStudioFieldFx({
					root,
					field,
				}),
			);
		// Form replacement, edits, and Overlay closure never replay this mount's opportunity.
	}, []);
	return rootRef;
};
