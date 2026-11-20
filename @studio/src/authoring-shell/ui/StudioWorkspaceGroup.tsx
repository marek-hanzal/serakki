import { FloatingPortal } from "@floating-ui/react";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { ChevronRight } from "lucide-react";
import { useCallback } from "react";
import type { StudioWorkspaceGroups } from "~studio/authoring-shell/constant/StudioWorkspaceGroups";
import type { StudioWorkspaceRoutes } from "~studio/authoring-shell/constant/StudioWorkspaceRoutes";
import { useHoverMenuController } from "~studio/studio-control/ui/useHoverMenuController";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ModalStyle } from "~/primitive/constant/ModalStyle";
import { workspaceTabClassName } from "~studio/studio-control/constant/workspaceTabClassName";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { Button } from "~/primitive/ui/Button";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";

interface StudioWorkspaceGroupProps {
	readonly group: StudioWorkspaceGroups.Group;
	readonly enabled: boolean;
	readonly open: boolean;
	readonly onOpenChangeFn: (groupId: StudioWorkspaceGroups.Id, open: boolean) => void;
	readonly canNavigateFn: () => boolean;
	readonly activeWorkspace: StudioWorkspaceRoutes.Id | undefined;
	readonly transitioningWorkspace: StudioWorkspaceRoutes.Id | undefined;
	readonly projectId: string;
	readonly workspaces: ReadonlyArray<StudioWorkspaceRoutes.Workspace>;
}

/** One labeled rail group projects its current workspace without replacing route ownership. */
export const StudioWorkspaceGroup = ({
	group,
	enabled,
	open,
	onOpenChangeFn,
	canNavigateFn,
	activeWorkspace,
	transitioningWorkspace,
	projectId,
	workspaces,
}: StudioWorkspaceGroupProps) => {
	const entry = useStudioEntry();
	const changeOpenFn = useCallback(
		(nextOpen: boolean) => onOpenChangeFn(group.id, nextOpen),
		[
			group.id,
			onOpenChangeFn,
		],
	);
	const menu = useHoverMenuController({
		enabled,
		open,
		onOpenChangeFn: changeOpenFn,
		placement: "right-start",
		offset: {
			mainAxis: 10,
			crossAxis: -8,
		},
	});
	const Icon = group.icon;
	return (
		<>
			<Button
				{...menu.getReferencePropsFn()}
				ref={menu.referenceRefFn}
				data-action={`open workspace group ${group.id}`}
				disabled={!enabled}
				className={`${workspaceTabClassName} relative h-16 w-full flex-col gap-1 text-[0.625rem] font-medium data-[ui-open=true]:bg-selection data-[ui-current=true]:data-[ui-open=true]:bg-accent`}
				data-workspace-group={group.id}
				{...readDataUiFn({
					dataUi: "StudioWorkspaceGroup",
					state: {
						current: group.links.some(({ id }) => id === activeWorkspace),
						transitioning: group.links.some(({ id }) => id === transitioningWorkspace),
						open,
					},
				})}
			>
				<Icon className="size-5" />
				<span>{group.label}</span>
				<ChevronRight className="absolute right-1 top-3 size-2.5" />
			</Button>
			{open ? (
				<FloatingPortal>
					<div
						ref={menu.menuRefFn}
						{...menu.getFloatingPropsFn()}
						style={menu.floatingStyles}
						className={`${ModalStyle.panel} z-40 w-80 overflow-y-auto overscroll-contain p-2`}
						data-ui="StudioWorkspaceMenu"
						data-workspace-group={group.id}
					>
						<div className="px-3 py-2 text-xs font-semibold tracking-widest text-subtle uppercase">
							{group.label}
						</div>
						{group.links.map(({ id, description }) => {
							const workspace = workspaces.find((candidate) => candidate.id === id);
							if (workspace === undefined) return null;
							const WorkspaceIcon = workspace.icon;
							return (
								<LinkButtonLink
									key={id}
									data-action={`open workspace ${id}`}
									from={entry}
									to={workspace.to}
									params={{
										projectId,
									}}
									disabled={!enabled}
									onClick={(event) => {
										if (!canNavigateFn()) {
											event.preventDefault();
											return;
										}
										onOpenChangeFn(group.id, false);
									}}
									className="flex items-start gap-3 rounded-xl px-3 py-3 text-left text-foreground hover:bg-selection hover:text-foreground hover:no-underline data-[ui-current=true]:bg-secondary-selected data-[ui-current=true]:text-secondary-foreground"
									data-workspace-id={id}
									{...readDataUiFn({
										dataUi: "StudioWorkspaceMenuLink",
										state: {
											current: activeWorkspace === id,
											transitioning: transitioningWorkspace === id,
										},
									})}
								>
									<WorkspaceIcon className="mt-0.5 size-5 shrink-0 text-accent" />
									<span className="min-w-0 flex-1">
										<span className="flex items-center justify-between gap-3">
											<span className="text-sm font-semibold">
												{workspace.label}
											</span>
											<kbd className="shrink-0 font-sans text-[0.625rem] text-muted">
												{formatForDisplay(workspace.shortcut)}
											</kbd>
										</span>
										<span className="mt-1 block text-xs leading-relaxed text-muted">
											{description}
										</span>
									</span>
								</LinkButtonLink>
							);
						})}
					</div>
				</FloatingPortal>
			) : null}
		</>
	);
};
