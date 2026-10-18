import { createContext, type PropsWithChildren, useContext, useMemo } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorItemSpotlight } from "~/authoring-shell/ui/EditorItemSpotlight";
import { EditorUnsavedChangesDialog } from "~/authoring-shell/ui/EditorUnsavedChangesDialog";
import { EditorWorkspaceNavigation } from "~/authoring-shell/ui/EditorWorkspaceNavigation";
import { useEditorActiveWorkspace } from "~/authoring-shell/ui/useEditorActiveWorkspace";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { useEditorItemSpotlightController } from "~/authoring-shell/ui/useEditorItemSpotlightController";
import { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";
import { useEditorWorkspaceShortcuts } from "~/authoring-shell/ui/useEditorWorkspaceShortcuts";

const EditorShellExitContext = createContext<useEditorShellCommands.Output["exit"] | undefined>(
	undefined,
);

export namespace useEditorShellNavigation {
	export interface Output {
		readonly enabled: boolean;
		readonly canNavigateFn: () => boolean;
	}
}

const EditorShellNavigationContext = createContext<useEditorShellNavigation.Output | undefined>(
	undefined,
);

/** Routed shortcuts borrow the Shell's live command and popup admission. */
export const useEditorShellNavigation = (): useEditorShellNavigation.Output => {
	const navigation = useContext(EditorShellNavigationContext);
	if (navigation === undefined) throw new Error("Editor shell navigation is not configured.");
	return navigation;
};

/** Descendant outer Back controls borrow the shell's exact guarded exit and pending state. */
export const useEditorShellExit = (): useEditorShellCommands.Output["exit"] => {
	const exit = useContext(EditorShellExitContext);
	if (exit === undefined) throw new Error("Editor shell exit is not configured.");
	return exit;
};

/** Keeps editor-wide navigation stable while child tools replace only the content surface. */
export const EditorShell = ({ children }: PropsWithChildren) => {
	const project = useEditorProject();
	const { activeWorkspace, transitioningWorkspace } = useEditorActiveWorkspace(project.projectId);
	const navigationBlocker = useEditorNavigationBlocker();
	const commands = useEditorShellCommands({
		projectId: project.projectId,
	});
	const shortcutsEnabled =
		!commands.exit.pending && !commands.refresh.pending && !navigationBlocker.promptOpen;
	const itemSpotlight = useEditorItemSpotlightController({
		canNavigateFn: commands.canNavigateFn,
		enabled: shortcutsEnabled,
		projectId: project.projectId,
	});
	const navigation = useMemo(
		() => ({
			enabled: shortcutsEnabled && !itemSpotlight.open,
			canNavigateFn: () => commands.canNavigateFn() && !itemSpotlight.isOpenFn(),
		}),
		[
			shortcutsEnabled,
			itemSpotlight.open,
			commands.canNavigateFn,
			itemSpotlight.isOpenFn,
		],
	);
	useEditorWorkspaceShortcuts({
		canNavigateFn: navigation.canNavigateFn,
		enabled: navigation.enabled,
		projectId: project.projectId,
	});

	return (
		<EditorShellNavigationContext value={navigation}>
			<EditorShellExitContext.Provider value={commands.exit}>
				<div
					className="grid h-full min-h-0 grid-cols-[auto_minmax(0,1fr)] overflow-hidden bg-[var(--ak-editor-background)] text-foreground"
					data-ui="EditorShell"
					style={{
						viewTransitionName: "serakki-editor-shell",
					}}
				>
					<EditorWorkspaceNavigation
						activeWorkspace={activeWorkspace}
						exitDisabled={commands.exit.disabled}
						exitPending={commands.exit.pending}
						onExitFn={commands.exit.closeFn}
						onRefreshFn={commands.refresh.refreshFn}
						projectId={project.projectId}
						refreshDisabled={commands.refresh.disabled}
						refreshPending={commands.refresh.pending}
						refreshTooltip={commands.refresh.tooltip}
						transitioningWorkspace={transitioningWorkspace}
					/>
					<main
						className="min-h-0 min-w-0 overflow-hidden bg-[var(--ak-editor-background)]"
						data-ui="EditorContent"
						style={{
							viewTransitionName: "serakki-editor-content",
						}}
					>
						{children}
					</main>
					{itemSpotlight.open ? <EditorItemSpotlight {...itemSpotlight} /> : null}
					<EditorUnsavedChangesDialog />
				</div>
			</EditorShellExitContext.Provider>
		</EditorShellNavigationContext>
	);
};
