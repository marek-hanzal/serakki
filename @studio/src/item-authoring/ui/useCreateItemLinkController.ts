import {
	useImperativeHandle,
	useRef,
	type ForwardedRef,
	type MouseEventHandler,
	type RefObject,
} from "react";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useRouteVisit } from "~studio/authoring-shell/ui/useRouteVisit";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

export namespace useCreateItemLinkController {
	export interface Props {
		readonly projectId: string;
		readonly resourceUid?: number;
		readonly shortcut?: string;
	}
	export interface Output {
		readonly disabled: boolean;
		readonly linkRef: RefObject<HTMLAnchorElement | null>;
		readonly onClickFn: MouseEventHandler<HTMLAnchorElement>;
	}
}

/** Admits creation from its source route; Router and Shell retain navigation admission and settlement. */
export const useCreateItemLinkController = (
	{ projectId, resourceUid, shortcut }: useCreateItemLinkController.Props,
	forwardedRef: ForwardedRef<HTMLAnchorElement>,
): useCreateItemLinkController.Output => {
	const navigation = useStudioShellNavigation();
	// Pending replacement or departure disowns the source before its anchor is unmounted.
	const canCreateFn = useRouteVisit({
		enabled: navigation.enabled,
		canNavigateFn: navigation.canNavigateFn,
		route:
			resourceUid === undefined
				? {
						path: "/studio/$projectId/items/list",
						params: {
							projectId,
						},
					}
				: {
						path: "/studio/$projectId/visual/$visualType/$resourceUid/detail",
						params: {
							projectId,
							visualType: "artwork",
							resourceUid,
						},
					},
	});

	const linkRef = useRef<HTMLAnchorElement>(null);
	useImperativeHandle<HTMLAnchorElement | null, HTMLAnchorElement | null>(
		forwardedRef,
		() => linkRef.current,
	);
	useSectionShortcuts({
		enabled: navigation.enabled,
		options:
			shortcut === undefined
				? []
				: [
						{
							shortcut,
						},
					],
		onSelectFn: () => {
			if (canCreateFn()) linkRef.current?.click();
		},
	});
	return {
		disabled: !navigation.enabled,
		linkRef,
		onClickFn: (event) => {
			if (!canCreateFn()) event.preventDefault();
		},
	};
};
