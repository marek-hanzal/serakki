import { createContext, type PropsWithChildren, useContext } from "react";

import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { EditorItemSpotlight } from "~/authoring-shell/ui/EditorItemSpotlight";
import { EditorUnsavedChangesDialog } from "~/authoring-shell/ui/EditorUnsavedChangesDialog";
import { EditorWorkspaceNavigation } from "~/authoring-shell/ui/EditorWorkspaceNavigation";
import { useEditorActiveWorkspace } from "~/authoring-shell/ui/useEditorActiveWorkspace";
import { useEditorNavigationBlocker } from "~/authoring-shell/ui/useEditorNavigationBlocker";
import { useEditorItemSpotlightController } from "~/authoring-shell/ui/useEditorItemSpotlightController";
import { useEditorShellCommands } from "~/authoring-shell/ui/useEditorShellCommands";
import { useEditorWorkspaceShortcuts } from "~/authoring-shell/ui/useEditorWorkspaceShortcuts";
import { useEditorWorkspaceTransition } from "~/authoring-shell/ui/useEditorWorkspaceTransition";

const EditorShellExitContext = createContext<useEditorShellCommands.Output["exit"] | undefined>(
	undefined,
);

/** Descendant outer Back controls borrow the shell's exact guarded exit and pending state. */
export const useEditorShellExit = (): useEditorShellCommands.Output["exit"] => {
	const exit = useContext(EditorShellExitContext);
	if (exit === undefined) throw new Error("Editor shell exit is not configured.");
	return exit;
};

/** Keeps editor-wide navigation stable while child tools replace only the content surface. */
export const EditorShell = ({ children }: PropsWithChildren) => {
	const project = useEditorProject();
	const activeWorkspace = useEditorActiveWorkspace(project.projectId);
	const navigationBlocker = useEditorNavigationBlocker();
	const commands = useEditorShellCommands({
		projectId: project.projectId,
	});
	const transition = useEditorWorkspaceTransition({
		projectId: project.projectId,
	});
	const shortcutsEnabled =
		!commands.exit.pending && !commands.refresh.pending && !navigationBlocker.promptOpen;
	const itemSpotlight = useEditorItemSpotlightController({
		enabled: shortcutsEnabled,
		projectId: project.projectId,
	});
	useEditorWorkspaceShortcuts({
		enabled: shortcutsEnabled && !itemSpotlight.open,
		projectId: project.projectId,
	});

	return (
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
					transitioningWorkspace={transition.workspace}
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
	);
};
