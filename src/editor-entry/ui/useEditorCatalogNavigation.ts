import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { useCallback, useLayoutEffect, useMemo } from "react";

import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";

export namespace useEditorCatalogNavigation {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
	}

	export interface Output {
		readonly enabled: boolean;
		readonly replaceFn: (buildTargetFn: () => ParsedLocation) => void;
	}
}

/** Owns catalog filter admission and retires obsolete replaces waiting in native history. */
export const useEditorCatalogNavigation = ({
	routeId,
	projectId,
}: useEditorCatalogNavigation.Props): useEditorCatalogNavigation.Output => {
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const owner = useMemo(
		() => ({
			active: false,
			releaseFn: (): void => undefined,
		}),
		[
			routeId,
			projectId,
			navigation.enabled,
			router,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			owner.releaseFn();
		};
	}, [
		owner,
	]);
	const replaceFn = useCallback(
		(buildTargetFn: () => ParsedLocation) => {
			if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return;
			// A pending project replacement or departure retires the rendered catalog before cleanup.
			if (
				!router
					.matchRoutes(router.state.location)
					.some(
						(match) =>
							match.routeId === routeId &&
							"projectId" in match.params &&
							match.params.projectId === projectId,
					)
			)
				return;
			owner.releaseFn();
			const origin = router.history.location;
			// Build only after admission: an old callback may no longer have a matching source route.
			const target = buildTargetFn();
			let active = true;
			// Native history retains its captured blocker list across awaits, including after unregistration.
			const stopFn = router.history.block({
				enableBeforeUnload: false,
				blockerFn: ({ nextLocation }) =>
					nextLocation.href === target.publicHref &&
					(!active ||
						!owner.active ||
						!navigation.canNavigateFn() ||
						router.history.location !== origin),
			});
			const releaseFn = () => {
				active = false;
				stopFn();
			};
			owner.releaseFn = releaseFn;
			void router
				.commitLocation({
					...target,
					replace: true,
				})
				.finally(releaseFn);
		},
		[
			routeId,
			projectId,
			router,
			navigation,
			owner,
		],
	);
	return {
		enabled: navigation.enabled,
		replaceFn,
	};
};
