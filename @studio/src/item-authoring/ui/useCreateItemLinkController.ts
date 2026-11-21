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
		readonly defaultTitle?: string;
		readonly resourceUid?: number;
		readonly shortcut?: string;
	}
	export interface Output {
		readonly disabled: boolean;
		readonly linkRef: RefObject<HTMLAnchorElement | null>;
		readonly onClickFn: MouseEventHandler<HTMLAnchorElement>;
	}
}

/** Owns one creation identity and its source lease; Router and Shell retain navigation admission and settlement. */
export const useCreateItemLinkController = (
	{ projectId, defaultTitle, resourceUid, shortcut }: useCreateItemLinkController.Props,
	forwardedRef: ForwardedRef<HTMLAnchorElement>,
): useCreateItemLinkController.Output => {
	const navigation = useStudioShellNavigation();
	// Pending replacement or departure retires the source before its anchor is unmounted.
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
						path: "/studio/$projectId/artwork/$resourceUid/detail",
						params: {
							projectId,
							resourceUid,
						},
					},
		// A changed seed title or shortcut also retires the source.
		deps: [
			defaultTitle,
			shortcut,
		],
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
