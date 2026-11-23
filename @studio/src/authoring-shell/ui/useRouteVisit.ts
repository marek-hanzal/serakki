import { type AnyRouter, type RegisteredRouter, useRouter } from "@tanstack/react-router";
import type { RoutePaths } from "@tanstack/router-core";
import { useCallback } from "react";
import { isMatching, P } from "ts-pattern";

export namespace useRouteVisit {
	/** The routed visit that delayed actions belong to, matched against the Router at call time. */
	export interface Route {
		/** Exact full path of the routed visit. */
		readonly path: RoutePaths<RegisteredRouter["routeTree"]>;
		/** Pattern over the route params. */
		readonly params: Readonly<Record<string, P.Pattern<unknown>>>;
		/** Pattern over the validated route search; omitted, any search belongs to the visit. */
		readonly search?: Readonly<Record<string, P.Pattern<unknown>>>;
	}
	export interface Props {
		/** Rendered Shell and caller admission; false refuses a routed call. */
		readonly enabled: boolean;
		/** Live Shell admission, read on every call; a routed visit requires it. */
		readonly canNavigateFn?: () => boolean;
		/** Local actions omit it: they belong to no routed visit and every call owns it. */
		readonly route?: Route;
	}
}

/**
 * Admits a delayed action (a shortcut, click, dialog confirm or finished import) only while Studio
 * navigation is admitted and the Router's current or pending location still matches its route.
 * A pending navigation keeps the old surface mounted until the successor commits, so only the
 * Router location shows that its callbacks no longer own the visit.
 */
export const useRouteVisit = ({
	enabled,
	canNavigateFn,
	route,
}: useRouteVisit.Props): (() => boolean) => {
	// Local actions (Board tools, capability toggles) also render outside the router and the Shell.
	const router: AnyRouter | null = useRouter({
		warn: false,
	});
	if (route !== undefined && (router === null || canNavigateFn === undefined))
		throw new Error("A routed visit needs the router and Shell navigation.");
	// Route patterns are plain literals; their serialized form keys the callback identity.
	const routeKey = route === undefined ? undefined : JSON.stringify(route);
	return useCallback(() => {
		if (route === undefined) return true;
		if (!enabled || router === null || canNavigateFn === undefined || !canNavigateFn())
			return false;
		return router.matchRoutes(router.state.location).some(
			isMatching({
				fullPath: route.path,
				params: route.params,
				search: route.search ?? P._,
			}),
		);
	}, [
		routeKey,
		enabled,
		router,
		canNavigateFn,
	]);
};
