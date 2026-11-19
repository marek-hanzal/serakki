import { type PropsWithChildren, useMemo } from "react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioItemSpotlight } from "~studio/authoring-shell/ui/StudioItemSpotlight";
import { StudioUnsavedChangesDialog } from "~studio/authoring-shell/ui/StudioUnsavedChangesDialog";
import { StudioWorkspaceNavigation } from "~studio/authoring-shell/ui/StudioWorkspaceNavigation";
import { useStudioActiveWorkspace } from "~studio/authoring-shell/ui/useStudioActiveWorkspace";
import { useStudioNavigationBlocker } from "~studio/authoring-shell/ui/useStudioNavigationBlocker";
import { useStudioItemSpotlightController } from "~studio/authoring-shell/ui/useStudioItemSpotlightController";
import { useStudioShellCommands } from "~studio/authoring-shell/ui/useStudioShellCommands";
import { useStudioWorkspaceShortcuts } from "~studio/authoring-shell/ui/useStudioWorkspaceShortcuts";

import { StudioShellExitContext } from "~studio/authoring-shell/ui/StudioShellExitContext";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";

/** Keeps studio-wide navigation stable while child tools replace only the content surface. */
export const StudioShell = ({ children }: PropsWithChildren) => {
	const project = useStudioProject();
	const { activeWorkspace, transitioningWorkspace } = useStudioActiveWorkspace(project.projectId);
	const navigationBlocker = useStudioNavigationBlocker();
	const commands = useStudioShellCommands({
		projectId: project.projectId,
	});
	const shortcutsEnabled =
		!commands.exit.pending && !commands.refresh.pending && !navigationBlocker.promptOpen;
	const itemSpotlight = useStudioItemSpotlightController({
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
	useStudioWorkspaceShortcuts({
		canNavigateFn: navigation.canNavigateFn,
		enabled: navigation.enabled,
		projectId: project.projectId,
	});

	return (
		<StudioShellNavigationContext value={navigation}>
			<StudioShellExitContext.Provider value={commands.exit}>
				<div
					className="grid h-full min-h-0 grid-cols-[auto_minmax(0,1fr)] has-[[data-ui=StudioBoardViewport][data-ui-fullscreen=true]]:grid-cols-[minmax(0,1fr)] [&:has([data-ui=StudioBoardViewport][data-ui-fullscreen=true])>[data-ui=StudioNavigation]]:hidden overflow-hidden bg-[var(--ak-studio-background)] text-foreground"
					data-ui="StudioShell"
					style={{
						viewTransitionName: "serakki-studio-shell",
					}}
				>
					<StudioWorkspaceNavigation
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
						className="min-h-0 min-w-0 overflow-hidden bg-[var(--ak-studio-background)]"
						data-ui="StudioContent"
						style={{
							viewTransitionName: "serakki-studio-content",
						}}
					>
						{children}
					</main>
					{itemSpotlight.open ? <StudioItemSpotlight {...itemSpotlight} /> : null}
					<StudioUnsavedChangesDialog />
				</div>
			</StudioShellExitContext.Provider>
		</StudioShellNavigationContext>
	);
};
