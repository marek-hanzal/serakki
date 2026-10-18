import { useEditorSearchDraft } from "~/editor-entry/ui/useEditorSearchDraft";
import { createClientOnlyFn } from "@tanstack/react-start";
import { getRouteApi, useRouter } from "@tanstack/react-router";
import { useLayoutEffect, useMemo } from "react";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { List } from "~/item-authoring/ui/List";

export const createStudioProjectIdEditorItemsListViewFn = createClientOnlyFn(
	(
		routeId:
			| "/desktop/studio/$projectId/editor/items/list"
			| "/my/studio/$projectId/editor/items/list"
			| "/editor-demo/studio/$projectId/editor/items/list",
	) => {
		return {
			component: () => {
				const search = getRouteApi(routeId).useSearch();
				const { projectId } = getRouteApi(routeId).useParams();
				const router = useRouter();
				const navigation = useEditorShellNavigation();
				const owner = useMemo(
					() => ({
						active: false,
						releaseFn: (): void => undefined,
					}),
					[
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
				const draft = useEditorSearchDraft({
					routeId,
					projectId,
					query: search.query ?? "",
				});
				return (
					<List
						query={search.query ?? ""}
						view={search.view ?? "name"}
						viewEnabled={navigation.enabled}
						onViewChangeFn={(view) => {
							if (!owner.active || !navigation.enabled || !navigation.canNavigateFn())
								return;
							// Pending project replacement or departure retires the rendered list before cleanup.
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
							const target = router.buildLocation({
								from: routeId,
								to: ".",
								search: (current) => ({
									...current,
									view: view === "name" ? undefined : view,
								}),
							});
							let active = true;
							// Native history awaits earlier blockers; its captured list must reject a retired filter too.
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
						}}
						inputQuery={draft.inputQuery}
						onQueryChangeFn={draft.changeFn}
					/>
				);
			},
		};
	},
);
