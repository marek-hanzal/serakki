import { RegistryContext } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useContext, useLayoutEffect, useMemo } from "react";

import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";
import { StudioMcpSections } from "./StudioMcpSections";

export namespace useStudioMcpControlsController {
	export interface Props {
		readonly section: StudioMcpSections.Id;
		readonly startLocalFn: () => void;
		readonly stopLocalFn: () => void;
	}

	export interface Output {
		readonly projectId: string;
		readonly startLocalFn: () => void;
		readonly stopLocalFn: () => void;
	}
}

/** Owns routed MCP control admission; overview and accepted command settlement keep their owners. */
export const useStudioMcpControlsController = ({
	section,
	startLocalFn,
	stopLocalFn,
}: useStudioMcpControlsController.Props): useStudioMcpControlsController.Output => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const router = useRouter();
	const registry = useContext(RegistryContext);
	const navigation = useStudioShellNavigation();
	const fullPath = resolvePath(studioEntry, "./mcp/$sectionId", "preserve");
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			project,
			section,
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
	const readActiveRouteFn = () => {
		if (!owner.active || !navigation.enabled || !navigation.canNavigateFn()) return;
		// Native pending destinations retire the old project's controls before React cleanup.
		return router
			.matchRoutes(router.state.location)
			.find(
				(match) =>
					match.fullPath === fullPath &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId,
			);
	};
	useSectionShortcuts({
		enabled: navigation.enabled,
		options: StudioMcpSections,
		onSelectFn: (candidate) => {
			if (readActiveRouteFn() === undefined) return;
			void router.navigate({
				from: studioEntry,
				to: "./mcp/$sectionId",
				params: {
					projectId: project.projectId,
					sectionId: candidate.id,
				},
			});
		},
	});
	const executeFn = (commandFn: () => void) => {
		const route = readActiveRouteFn();
		if (
			route === undefined ||
			registry.get(StudioProjectAtom(project.projectId)) !== project ||
			!("sectionId" in route.params) ||
			route.params.sectionId !== section
		)
			return;
		commandFn();
	};
	return {
		projectId: project.projectId,
		startLocalFn: () => executeFn(startLocalFn),
		stopLocalFn: () => executeFn(stopLocalFn),
	};
};
