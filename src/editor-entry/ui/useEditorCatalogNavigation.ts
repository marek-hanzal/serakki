import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { EditorProjectReplacementEpochAtom } from "~/authoring-session/atom/EditorProjectReplacementEpochAtom";
import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { useEditorShellNavigation } from "~/authoring-shell/ui/useEditorShellNavigation";

export namespace useEditorCatalogNavigation {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly routeParams?: Readonly<Record<string, string>>;
	}

	export interface Output {
		readonly enabled: boolean;
		readonly canActFn: () => boolean;
		readonly replaceFn: (buildTargetFn: () => ParsedLocation) => void;
	}
}

/** Owns catalog control admission and retires obsolete replaces waiting in native history. */
export const useEditorCatalogNavigation = ({
	routeId,
	projectId,
	routeParams,
}: useEditorCatalogNavigation.Props): useEditorCatalogNavigation.Output => {
	const router = useRouter();
	const navigation = useEditorShellNavigation();
	const registry = use(RegistryContext);
	const epochAtom = EditorProjectReplacementEpochAtom(projectId);
	const epoch = useAtomValue(epochAtom);
	const owner = useMemo(
		() => ({
			active: false,
			releaseFn: (): void => undefined,
		}),
		[
			routeId,
			projectId,
			routeParams,
			epoch,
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
	const canActFn = useCallback(
		() =>
			owner.active &&
			navigation.enabled &&
			navigation.canNavigateFn() &&
			registry.get(epochAtom) === epoch &&
			router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.routeId === routeId &&
						"projectId" in match.params &&
						match.params.projectId === projectId &&
						(routeParams === undefined ||
							Object.entries(routeParams).every(
								([key, value]) => Reflect.get(match.params, key) === value,
							)),
				),
		[
			owner,
			navigation,
			registry,
			epochAtom,
			epoch,
			router,
			routeId,
			projectId,
			routeParams,
		],
	);
	const replaceFn = useCallback(
		(buildTargetFn: () => ParsedLocation) => {
			if (!canActFn()) return;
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
					(!active || !canActFn() || router.history.location !== origin),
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
			canActFn,
			router,
			owner,
		],
	);
	return {
		enabled: navigation.enabled,
		canActFn,
		replaceFn,
	};
};
