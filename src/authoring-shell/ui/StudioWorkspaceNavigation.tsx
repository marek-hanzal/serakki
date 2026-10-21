import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioPersistenceStatus } from "~/authoring-shell/ui/StudioPersistenceStatus";
import { useStudioAvailableWorkspaces } from "~/authoring-shell/ui/useStudioAvailableWorkspaces";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { LogOut, RefreshCw } from "lucide-react";
import type { StudioWorkspaceRoutes } from "~/authoring-shell/constant/StudioWorkspaceRoutes";
import { Button } from "~/ui/ui/Button";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";
import { WorkspaceNavigation } from "~/ui/ui/WorkspaceNavigation";
import { workspaceTabClassName } from "~/ui/constant/workspaceTabClassName";

interface StudioWorkspaceNavigationProps {
	readonly activeWorkspace: StudioWorkspaceRoutes.Id | undefined;
	readonly exitDisabled: boolean;
	readonly exitPending: boolean;
	readonly onExitFn: () => void;
	readonly onRefreshFn?: () => void;
	readonly projectId: string;
	readonly refreshDisabled: boolean;
	readonly refreshPending: boolean;
	readonly refreshTooltip: string;
	readonly transitioningWorkspace: StudioWorkspaceRoutes.Id | undefined;
}

/** Renders the stable workspace navigation and its two process commands. */
export const StudioWorkspaceNavigation = ({
	activeWorkspace,
	exitDisabled,
	exitPending,
	onExitFn,
	onRefreshFn,
	projectId,
	refreshDisabled,
	refreshPending,
	refreshTooltip,
	transitioningWorkspace,
}: StudioWorkspaceNavigationProps) => {
	const studioEntry = useStudioEntry();
	const translator = useTranslator();
	const workspaces = useStudioAvailableWorkspaces();
	return (
		<WorkspaceNavigation
			dataUi="StudioNavigation"
			style={{
				viewTransitionName: "serakki-studio-navigation",
			}}
			commands={
				<>
					<StudioPersistenceStatus projectId={projectId} />
					{onRefreshFn === undefined ? null : (
						<Tooltip
							content={refreshTooltip}
							placement="right"
						>
							<Button
								data-action="refresh project"
								className="size-11 min-h-0 shrink-0 border-transparent bg-transparent p-0 shadow-none hover:border-transparent hover:bg-surface-raised"
								data-ui="StudioProjectRefresh"
								disabled={refreshDisabled}
								cursorIntent={refreshPending ? "progress" : undefined}
								onClick={onRefreshFn}
							>
								<RefreshCw className="size-5" />
							</Button>
						</Tooltip>
					)}
					<Tooltip
						content={translator.textFn("Exit")}
						placement="right"
					>
						<Button
							data-action="exit studio"
							className="size-11 min-h-0 shrink-0 border-transparent bg-transparent p-0 shadow-none hover:border-transparent hover:bg-surface-raised"
							data-ui="StudioExit"
							disabled={exitDisabled}
							cursorIntent={exitPending ? "progress" : undefined}
							onClick={onExitFn}
						>
							<LogOut className="size-5" />
						</Button>
					</Tooltip>
				</>
			}
		>
			{workspaces.map((workspace) => {
				const { icon: Icon, id, label, shortcut, to } = workspace;
				return (
					<Tooltip
						key={id}
						content={`${translator.textFn(label)} · ${formatForDisplay(shortcut)}`}
						placement="right"
					>
						<ButtonLink
							data-action={`open workspace ${id}`}
							from={studioEntry}
							to={to}
							params={{
								projectId,
							}}
							className={workspaceTabClassName}
							data-workspace-id={id}
							{...readDataUiFn({
								dataUi: "StudioWorkspaceTab",
								state: {
									current: activeWorkspace === id,
									transitioning: transitioningWorkspace === id,
								},
							})}
						>
							<Icon className="size-5" />
						</ButtonLink>
					</Tooltip>
				);
			})}
		</WorkspaceNavigation>
	);
};
