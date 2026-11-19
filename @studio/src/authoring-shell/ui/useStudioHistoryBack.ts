import { useRouter, useRouterState } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo } from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

/** Uses the real browser entry and falls back only for a direct Studio deep link. */
export const useStudioHistoryBack = () => {
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const source = useRouterState({
		select: (state) => state.resolvedLocation ?? state.location,
	});
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			router,
			source,
			navigation.enabled,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	return useCallback(
		(onFallbackFn: () => void) => {
			// Consume rejected clicks too: returning false would let the typed fallback Link navigate.
			if (
				!owner.active ||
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
			owner,
		],
	);
};
