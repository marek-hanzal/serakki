import { useHotkeys } from "@tanstack/react-hotkeys";
import { useContext } from "react";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";

export namespace useSectionShortcuts {
	export interface Props<Option> {
		readonly enabled?: boolean;
		readonly onSelectFn: (option: Option) => void;
		readonly options: ReadonlyArray<Option>;
		/**
		 * Routed choices act only under the Shell's navigation admission and while their visit still
		 * owns the router location, including a pending one. Local choices omit it.
		 */
		readonly route?: useRouteVisit.Route;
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
	// Local choices also render outside the Shell.
	const navigation = useContext(StudioShellNavigationContext);
	const admitted = enabled && (route === undefined || navigation?.enabled === true);
	const ownsVisitFn = useRouteVisit({
		enabled: admitted,
		canNavigateFn: navigation?.canNavigateFn,
		route,
	});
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
