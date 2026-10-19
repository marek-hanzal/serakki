import { RegistryContext } from "@effect/atom-react";
import { resolvePath, useRouter } from "@tanstack/react-router";
import { useContext, useLayoutEffect, useMemo } from "react";

import { EditorProjectAtom } from "~/authoring-session/atom/EditorProjectAtom";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useEditorShellNavigation } from "~/authoring-shell/ui/EditorShell";
import { useStudioEntry } from "~/editor-entry/ui/StudioEntry";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";
import { EditorMcpSections, type EditorMcpSectionId } from "./EditorMcpSections";

export namespace useEditorMcpControlsController {
	export interface Props {
		readonly section: EditorMcpSectionId;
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
export const useEditorMcpControlsController = ({
	section,
	startLocalFn,
	stopLocalFn,
}: useEditorMcpControlsController.Props): useEditorMcpControlsController.Output => {
	const studioEntry = useStudioEntry();
	const project = useEditorProject();
	const router = useRouter();
	const registry = useContext(RegistryContext);
	const navigation = useEditorShellNavigation();
	const routeId = resolvePath(studioEntry, "./mcp/$sectionId", "preserve");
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
					match.routeId === routeId &&
					"projectId" in match.params &&
					match.params.projectId === project.projectId,
			);
	};
	useSectionShortcuts({
		enabled: navigation.enabled,
		options: EditorMcpSections,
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
			registry.get(EditorProjectAtom(project.projectId)) !== project ||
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
