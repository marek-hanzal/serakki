import { useLayoutEffect, useRef } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { focusEditorFieldFx } from "~/editor-control/fx/focusEditorFieldFx";
import type { useTemplateFormNavigation } from "~/template-authoring/ui/useTemplateFormNavigation";

/** Section arrivals may focus the title only in the currently usable, uncovered form. */
export const useTemplateFormFocus = ({
	section,
}: Pick<useTemplateFormNavigation.Props, "section">) => {
	const rootRef = useRef<HTMLDivElement>(null);
	useLayoutEffect(() => {
		if (section !== "general") return;
		const root = rootRef.current;
		if (root === null) return;
		const field = root.querySelector<HTMLInputElement>('input[name="title"]');
		if (field === null) return;
		RendererRuntime.runSync(
			focusEditorFieldFx({
				root,
				field,
			}),
		);
	}, [
		section,
	]);
	return rootRef;
};
