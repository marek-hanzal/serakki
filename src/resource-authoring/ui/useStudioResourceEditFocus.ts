import { useLayoutEffect, type RefObject } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { focusStudioFieldFx } from "~/studio-control/fx/focusStudioFieldFx";

/** Resource Edit gets one entry focus opportunity; publications and closing covers never replay it. */
export const useStudioResourceEditFocus = (formRef: RefObject<HTMLElement | null>) => {
	useLayoutEffect(() => {
		const root = formRef.current;
		const title = root?.querySelector<HTMLInputElement>('input[name="title"]');
		if (root !== null && title != null)
			RendererRuntime.runSync(
				focusStudioFieldFx({
					root,
					field: title,
				}),
			);
	}, []);
};
