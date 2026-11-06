import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { Effect } from "effect";
import { resolvePath, useRouter } from "@tanstack/react-router";
import {
	useImperativeHandle,
	useLayoutEffect,
	useMemo,
	useRef,
	useState,
	type ForwardedRef,
	type MouseEventHandler,
	type RefObject,
} from "react";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

export namespace useCreateItemLinkController {
	export interface Props {
		readonly projectId: string;
		readonly defaultTitle?: string;
		readonly resourceUid?: string;
		readonly shortcut?: string;
	}
	export interface Output {
		readonly uid: string;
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
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const navigation = useStudioShellNavigation();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			projectId,
			resourceUid,
			defaultTitle,
			shortcut,
			navigation.enabled,
			router,
			studioEntry,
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
	const canCreateFn = () => {
		if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return false;
		const routeId = resolvePath(
			studioEntry,
			resourceUid === undefined ? "./items/list" : "./artwork/$resourceUid/detail",
			"preserve",
		);
		// Pending replacement or departure retires the source before its anchor is unmounted.
		return router
			.matchRoutes(router.state.location)
			.some(
				(match) =>
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === projectId &&
					(resourceUid === undefined ||
						("resourceUid" in match.params &&
							match.params.resourceUid === resourceUid)),
			);
	};

	const [uid] = useState(() =>
		RendererRuntime.runSync(Effect.flatMap(RuntimeIdentityFx, (identityFx) => identityFx)),
	);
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
		uid,
		disabled: !navigation.enabled,
		linkRef,
		onClickFn: (event) => {
			if (!canCreateFn()) event.preventDefault();
		},
	};
};
