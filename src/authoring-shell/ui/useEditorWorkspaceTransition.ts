import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { flushSync } from "react-dom";

import {
	EditorWorkspaceRoutes,
	type EditorWorkspaceId,
} from "~/authoring-shell/ui/useEditorActiveWorkspace";

export namespace useEditorWorkspaceTransition {
	export interface Props {
		readonly projectId: string;
	}

	export interface Output {
		readonly workspace: EditorWorkspaceId | undefined;
	}
}

/** Projects the latest accepted router destination while its workspace is resolving. */
export const useEditorWorkspaceTransition = ({
	projectId,
}: useEditorWorkspaceTransition.Props): useEditorWorkspaceTransition.Output => {
	const studioEntry = useStudioEntry();
	const router = useRouter();
	const [workspace, setWorkspaceFn] = useState<EditorWorkspaceId>();

	useEffect(() => {
		const unsubscribeBeforeNavigateFn = router.subscribe(
			"onBeforeNavigate",
			({ toLocation }) => {
				const matches = router.matchRoutes(toLocation.pathname, toLocation.search);
				const destination = EditorWorkspaceRoutes.find(({ matchTo }) =>
					matches.some(
						(route) =>
							route.routeId === resolvePath(studioEntry, matchTo) &&
							"projectId" in route.params &&
							route.params.projectId === projectId,
					),
				)?.id;
				flushSync(() => setWorkspaceFn(destination));
			},
		);
		const unsubscribeResolvedFn = router.subscribe("onResolved", () =>
			setWorkspaceFn(undefined),
		);
		return () => {
			unsubscribeBeforeNavigateFn();
			unsubscribeResolvedFn();
		};
	}, [
		studioEntry,
		projectId,
		router,
	]);

	return {
		workspace,
	};
};
