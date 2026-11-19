import { useBlocker, useRouter } from "@tanstack/react-router";
import { useSyncExternalStore } from "react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useStudioUnsavedChangesOwner } from "~studio/authoring-session/ui/useStudioUnsavedChangesOwner";
import { ProjectWriteAdmission } from "~studio/project-authoring/service/ProjectWriteAdmission";

export namespace useStudioNavigationBlocker {
	export interface Output {
		readonly promptOpen: boolean;
	}
}

/** Holds the routed session through replacement or identity rename and checks its dirty drafts. */
export const useStudioNavigationBlocker = (): useStudioNavigationBlocker.Output => {
	const router = useRouter();
	const owner = useStudioUnsavedChangesOwner();
	const writeAdmission = RendererRuntime.runSync(ProjectWriteAdmission);
	const state = useSyncExternalStore(owner.subscribeFn, owner.getSnapshotFn, owner.getSnapshotFn);

	useBlocker({
		enableBeforeUnload: false,
		shouldBlockFn: async ({ next }) => {
			if (writeAdmission.isNavigationBlockedFn()) return true;
			// The upstream blocker passes raw params; native matching applies the route parsers without loaders.
			const matches = router.matchRoutes(next.pathname, next.search);
			const destination = matches.at(-1);
			const validDestination =
				destination?.routeId === next.routeId &&
				matches.every(
					(match) =>
						match.paramsError === undefined &&
						match.searchError === undefined &&
						!match._notFound,
				);
			const allowed = await owner.requestLeaveFn(validDestination ? destination : undefined);
			// A project operation may start while the earlier leave decision is pending.
			return writeAdmission.isNavigationBlockedFn() || !allowed;
		},
	});

	return {
		promptOpen: state.promptOpen,
	};
};
