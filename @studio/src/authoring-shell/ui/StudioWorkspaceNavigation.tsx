import { StudioPersistenceStatus } from "~studio/authoring-shell/ui/StudioPersistenceStatus";
import { useStudioAvailableWorkspaces } from "~studio/authoring-shell/ui/useStudioAvailableWorkspaces";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { useCallback, useLayoutEffect, useState } from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { DoorOpen, RefreshCw } from "lucide-react";
import { StudioWorkspaceGroups } from "~studio/authoring-shell/constant/StudioWorkspaceGroups";
import { StudioWorkspaceGroup } from "~studio/authoring-shell/ui/StudioWorkspaceGroup";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import type { StudioWorkspaceRoutes } from "~studio/authoring-shell/constant/StudioWorkspaceRoutes";
import { Button } from "~/primitive/ui/Button";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Tooltip } from "~/primitive/ui/Tooltip";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { workspaceTabClassName } from "~studio/studio-control/constant/workspaceTabClassName";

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
	const workspaces = useStudioAvailableWorkspaces();
	const navigation = useStudioShellNavigation();
	const router = useRouter();
	const ownsProjectTargetFn = useCallback(
		() =>
			router
				.matchRoutes(router.state.location)
				.some(
					(match) =>
						match.fullPath === "/studio/$projectId" &&
						"projectId" in match.params &&
						match.params.projectId === projectId,
				),
		[
			router,
			projectId,
		],
	);
	const currentProject = useRouterState({
		select: () => ownsProjectTargetFn(),
	});
	const enabled = navigation.enabled && currentProject;
	const canNavigateFn = useCallback(
		() => navigation.canNavigateFn() && ownsProjectTargetFn(),
		[
			navigation.canNavigateFn,
			ownsProjectTargetFn,
		],
	);
	const visitKey = useRouterState({
		select: (state) => state.location.state.__TSR_key,
	});
	const [openGroup, setOpenGroupFn] = useState<StudioWorkspaceGroups.Id>();
	useLayoutEffect(
		() => setOpenGroupFn(undefined),
		[
			projectId,
			visitKey,
			enabled,
		],
	);
	const changeOpenGroupFn = useCallback(
		(groupId: StudioWorkspaceGroups.Id, open: boolean) => {
			if (
				// biome-ignore lint/plugin/review-long-condition: Opening a group needs enabled navigation in the captured visit. Closing the current group still works when navigation retires.
				open &&
				(!enabled || !canNavigateFn() || router.state.location.state.__TSR_key !== visitKey)
			)
				return;
			setOpenGroupFn((current) => {
				if (open) return groupId;
				return current === groupId ? undefined : current;
			});
		},
		[
			enabled,
			canNavigateFn,
			router,
			visitKey,
		],
	);
	return (
		<aside
			className="relative z-20 flex min-h-0 w-20 flex-col items-center gap-2 border-r border-line bg-[var(--ak-studio-background)] p-2"
			data-ui="StudioNavigation"
			style={{
				viewTransitionName: "serakki-studio-navigation",
			}}
		>
			<Scrollable
				as="nav"
				className="ak-workspace-tabs flex min-h-0 w-full flex-col items-center gap-1 [scrollbar-width:none]!"
			>
				{workspaces
					.filter(({ id }) => id === "dashboard" || id === "board")
					.map((workspace) => {
						const { icon: Icon, id, label, shortcut, to, params } = workspace;
						return (
							<Tooltip
								key={id}
								content={`${label} · ${formatForDisplay(shortcut)}`}
								placement="right"
							>
								<ButtonLink
									data-action={`open workspace ${id}`}
									to={to}
									params={{
										projectId,
										...params,
									}}
									disabled={!enabled}
									onClick={(event) => {
										if (!canNavigateFn()) event.preventDefault();
									}}
									className={`${workspaceTabClassName} h-16 w-full flex-col gap-1 text-[0.625rem] font-medium`}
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
									<span>{label}</span>
								</ButtonLink>
							</Tooltip>
						);
					})}
				<div className="my-1 w-8 shrink-0 border-t border-line" />
				{/* Keep triggers mounted across same-project routes so a stationary pointer does not reopen a retired menu. */}
				{StudioWorkspaceGroups.map((group) =>
					group.links.some(({ id }) =>
						workspaces.some((workspace) => workspace.id === id),
					) ? (
						<StudioWorkspaceGroup
							key={`${projectId}:${group.id}`}
							group={group}
							enabled={enabled}
							open={enabled && openGroup === group.id}
							canNavigateFn={canNavigateFn}
							onOpenChangeFn={changeOpenGroupFn}
							activeWorkspace={activeWorkspace}
							transitioningWorkspace={transitioningWorkspace}
							projectId={projectId}
							workspaces={workspaces}
						/>
					) : null,
				)}
			</Scrollable>
			<div className="mt-auto flex w-full shrink-0 flex-col items-center gap-2">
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
					content="Exit"
					placement="right"
				>
					<Button
						data-action="exit studio"
						className={`${workspaceTabClassName} h-16 w-full flex-col gap-1 text-[0.625rem] font-medium`}
						data-ui="StudioExit"
						disabled={exitDisabled}
						cursorIntent={exitPending ? "progress" : undefined}
						onClick={onExitFn}
					>
						<DoorOpen className="size-5" />
					</Button>
				</Tooltip>
			</div>
		</aside>
	);
};
