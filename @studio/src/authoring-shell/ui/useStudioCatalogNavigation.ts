import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import { type ParsedLocation, useRouter } from "@tanstack/react-router";
import { use, useCallback, useLayoutEffect, useMemo } from "react";
import { useStudioReturnNavigation } from "~studio/authoring-shell/ui/useStudioReturnNavigation";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";

export namespace useStudioCatalogNavigation {
	export interface Props {
		readonly routeId: string;
		readonly projectId: string;
		readonly routeParams?: Readonly<Record<string, string | number>>;
	}

	export interface Output {
		readonly enabled: boolean;
		readonly canActFn: () => boolean;
		readonly replaceFn: (buildTargetFn: () => ParsedLocation) => void;
	}
}

/** Owns catalog control admission; native search replacement goes through the guarded return. */
export const useStudioCatalogNavigation = ({
	routeId,
	projectId,
	routeParams,
}: useStudioCatalogNavigation.Props): useStudioCatalogNavigation.Output => {
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const registry = use(RegistryContext);
	const epochAtom = StudioProjectReplacementEpochAtom(projectId);
	const epoch = useAtomValue(epochAtom);
	const owner = useMemo(
		() => ({
			active: false,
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
	const { returnFn } = useStudioReturnNavigation({
		owner,
		ownsSourceFn: canActFn,
	});
	const replaceFn = useCallback(
		(buildTargetFn: () => ParsedLocation) => {
			// Build only after admission: an old callback may no longer have a matching source route.
			if (canActFn()) void returnFn(buildTargetFn(), true);
		},
		[
			canActFn,
			returnFn,
		],
	);
	return {
		enabled: navigation.enabled,
		canActFn,
		replaceFn,
	};
};
