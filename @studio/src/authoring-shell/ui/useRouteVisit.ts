import { type AnyRouter, resolvePath, useRouter } from "@tanstack/react-router";
import { useCallback, useContext, useLayoutEffect, useMemo } from "react";
import { isMatching, P } from "ts-pattern";
import { StudioEntryContext } from "~studio/studio-entry/ui/StudioEntryContext";

export namespace useRouteVisit {
	/**
	 * The routed visit that delayed actions belong to; any change to it retires the previous visit.
	 * Plain param and search values identify the visit; its patterns stay fixed for its lifetime.
	 */
	export interface Route {
		/** Route literal relative to the Studio entry. */
		readonly path: string;
		/** Pattern over the route params. */
		readonly params: Readonly<Record<string, P.Pattern<unknown>>>;
		/** Pattern over the validated route search; omitted, any search belongs to the visit. */
		readonly search?: Readonly<Record<string, P.Pattern<unknown>>>;
	}
	export interface Props {
		/**
		 * Rendered Shell and caller admission; false refuses a routed call and a change retires the
		 * visit.
		 */
		readonly enabled: boolean;
		/** Live Shell admission, read on every call; a routed visit requires it. */
		readonly canNavigateFn?: () => boolean;
		/** Values outside the route that also identify the visit. */
		readonly deps?: ReadonlyArray<unknown>;
		/** Local actions omit it: they belong to no routed visit and every call owns it. */
		readonly route?: Route;
	}
}

/**
 * Owns one routed visit for delayed actions: a shortcut, click, dialog confirm or finished import.
 * The returned `ownsVisitFn` keeps its identity while the visit and `canNavigateFn` do, and admits
 * a call only while this instance is mounted, Studio navigation is admitted and the Router's
 * current or pending location still matches the route. A pending navigation must retire the visit
 * before React unmounts it: the old surface stays mounted and its callbacks stay reachable until
 * the successor commits, so only the Router location shows that they no longer own it.
 */
export const useRouteVisit = ({
	enabled,
	canNavigateFn,
	deps = [],
	route,
}: useRouteVisit.Props): (() => boolean) => {
	// Local actions (Board tools, capability toggles) also render outside the router and the Shell.
	const router: AnyRouter | null = useRouter({
		warn: false,
	});
	const studioEntry = useContext(StudioEntryContext);
	const shell =
		router === null || studioEntry === undefined || canNavigateFn === undefined
			? undefined
			: {
					router,
					studioEntry,
					canNavigateFn,
				};
	if (route !== undefined && shell === undefined)
		throw new Error("A routed visit needs the router, Studio entry and Shell navigation.");
	const visit = useMemo(
		() => ({
			active: false,
		}),
		[
			route === undefined ? undefined : JSON.stringify(route),
			enabled,
			router,
			studioEntry,
			...deps,
		],
	);
	useLayoutEffect(() => {
		visit.active = true;
		return () => {
			visit.active = false;
		};
	}, [
		visit,
	]);
	// The visit already keys the route's plain values, admission, Router and entry.
	return useCallback(() => {
		if (route === undefined) return true;
		if (!visit.active || !enabled || shell === undefined) return false;
		if (!shell.canNavigateFn()) return false;
		// A pending navigation can replace the visit before React retires it.
		return shell.router.matchRoutes(shell.router.state.location).some(
			isMatching({
				fullPath: resolvePath(shell.studioEntry, route.path, "preserve"),
				params: route.params,
				search: route.search ?? P._,
			}),
		);
	}, [
		visit,
		canNavigateFn,
	]);
};
