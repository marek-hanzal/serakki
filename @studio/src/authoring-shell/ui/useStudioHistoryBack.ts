import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

/** Uses the real browser entry and falls back only for a direct Studio deep link. */
export const useStudioHistoryBack = () => {
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	return useCallback(
		(onFallbackFn: () => void) => {
			// Consume rejected clicks too: returning false would let the typed fallback Link navigate.
			// A pending navigation already replaced the page this Back belongs to.
			if (
				!navigation.enabled ||
				!navigation.canNavigateFn() ||
				router.state.location !== source
			)
				return true;
			if (router.history.canGoBack()) {
				router.history.back();
				return true;
			}
			onFallbackFn();
			return false;
		},
		[
			router,
			navigation,
			source,
		],
	);
};
