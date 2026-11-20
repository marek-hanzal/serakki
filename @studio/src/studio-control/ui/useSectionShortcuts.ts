import { useHotkeys } from "@tanstack/react-hotkeys";
import { type AnyRouter, resolvePath, useRouter } from "@tanstack/react-router";
import { useContext, useLayoutEffect, useMemo } from "react";
import { isMatching, P } from "ts-pattern";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { StudioEntryContext } from "~studio/studio-entry/ui/StudioEntryContext";

export namespace useSectionShortcuts {
	/** The routed visit that section choices belong to; any change to it retires the previous visit. */
	export interface Route {
		/** Route literal relative to the Studio entry. */
		readonly path: string;
		/** Pattern over the route params; plain values identify the visit. */
		readonly params: Readonly<Record<string, P.Pattern<unknown>>>;
		/** Pattern over the validated route search. */
		readonly search?: Readonly<Record<string, P.Pattern<unknown>>>;
	}
	export interface Props<Option> {
		readonly enabled?: boolean;
		readonly onSelectFn: (option: Option) => void;
		readonly options: ReadonlyArray<Option>;
		/**
		 * Routed choices act only under the Shell's navigation admission and while their visit still
		 * owns the router location, including a pending one. Local choices omit it.
		 */
		readonly route?: Route;
	}
}

/** Registers only the mounted surface's section choices; a routed choice acts only for its live visit. */
export const useSectionShortcuts = <
	Option extends {
		readonly shortcut?: string;
		readonly shift?: boolean;
	},
>({
	enabled = true,
	onSelectFn,
	options,
	route,
}: useSectionShortcuts.Props<Option>) => {
	// Local choices (Board tools, capability toggles) also render outside the router and the Shell.
	const router: AnyRouter | null = useRouter({
		warn: false,
	});
	const studioEntry = useContext(StudioEntryContext);
	const navigation = useContext(StudioShellNavigationContext);
	const shell =
		router === null || studioEntry === undefined || navigation === undefined
			? undefined
			: {
					router,
					studioEntry,
					navigation,
				};
	if (route !== undefined && shell === undefined)
		throw new Error("Routed section shortcuts need the router, Studio entry and Shell.");
	const admitted = enabled && (route === undefined || shell?.navigation.enabled === true);
	const visit = useMemo(
		() => ({
			active: false,
		}),
		[
			route === undefined ? undefined : JSON.stringify(route),
			admitted,
			router,
			studioEntry,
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
	const ownsVisitFn = () => {
		if (route === undefined) return true;
		if (!visit.active || !admitted || shell === undefined) return false;
		if (!shell.navigation.canNavigateFn()) return false;
		// A pending navigation can replace the visit before React retires it.
		return shell.router.matchRoutes(shell.router.state.location).some(
			isMatching({
				fullPath: resolvePath(shell.studioEntry, route.path, "preserve"),
				params: route.params,
				search: route.search ?? P._,
			}),
		);
	};
	useHotkeys(
		options.flatMap((option) =>
			option.shortcut === undefined
				? []
				: [
						{
							hotkey: {
								key: option.shortcut,
								shift: option.shift ?? false,
							},
							callback: (event: KeyboardEvent) => {
								if (event.defaultPrevented || event.repeat || event.isComposing)
									return;
								event.preventDefault();
								event.stopPropagation();
								if (ownsVisitFn()) onSelectFn(option);
							},
						},
					],
		),
		{
			enabled: admitted,
			ignoreInputs: true,
			preventDefault: false,
			stopPropagation: false,
		},
	);
};
