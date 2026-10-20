import { useLayoutEffect, type RefObject } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { focusEditorFieldFx } from "~/editor-control/fx/focusEditorFieldFx";

/** Resource Edit gets one entry focus opportunity; publications and closing covers never replay it. */
export const useEditorResourceEditFocus = (formRef: RefObject<HTMLElement | null>) => {
	useLayoutEffect(() => {
		const root = formRef.current;
		const title = root?.querySelector<HTMLInputElement>('input[name="title"]');
		if (root !== null && title != null)
			RendererRuntime.runSync(
				focusEditorFieldFx({
					root,
					field: title,
				}),
			);
	}, []);
};
