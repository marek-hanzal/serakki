import { useEditorAvailableWorkspaces } from "~/authoring-shell/ui/useEditorAvailableWorkspaces";
import { useTranslator } from "~/translation/ui/useTranslator";
import { formatForDisplay } from "@tanstack/react-hotkeys";
import { LogOut, RefreshCw } from "lucide-react";

import { type EditorWorkspaceId } from "~/authoring-shell/ui/useEditorActiveWorkspace";
import { Button, ButtonLink } from "~/ui/ui/Button";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { Tooltip } from "~/ui/ui/Tooltip";

const tabClassName =
	"ak-editor-workspace-tab size-11 min-h-0 shrink-0 border-transparent bg-transparent p-0 shadow-none transition-none hover:bg-surface-raised";

interface EditorWorkspaceNavigationProps {
	readonly activeWorkspace: EditorWorkspaceId | undefined;
	readonly exitDisabled: boolean;
	readonly exitPending: boolean;
	readonly onExitFn: () => void;
	readonly onRefreshFn?: () => void;
	readonly projectId: string;
	readonly refreshDisabled: boolean;
	readonly refreshPending: boolean;
	readonly refreshTooltip: string;
	readonly transitioningWorkspace: EditorWorkspaceId | undefined;
}

/** Renders the stable workspace navigation and its two process commands. */
export const EditorWorkspaceNavigation = ({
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
}: EditorWorkspaceNavigationProps) => {
	const translator = useTranslator();
	const workspaces = useEditorAvailableWorkspaces();
	return (
		<aside
			className="relative z-20 flex min-h-0 w-16 flex-col items-center gap-2 border-r border-line bg-[var(--ak-editor-background)] p-2"
			data-ui="EditorNavigation"
			style={{
				viewTransitionName: "serakki-editor-navigation",
			}}
		>
			<nav className="ak-editor-workspace-tabs flex min-h-0 flex-col items-center gap-1">
				{workspaces.map((workspace) => {
					const { icon: Icon, id, label, shortcut, to } = workspace;
					return (
						<Tooltip
							key={id}
							content={`${translator.textFn(label)} · ${formatForDisplay(shortcut)}`}
							placement="right"
						>
							<ButtonLink
								to={to}
								params={{
									projectId,
								}}
								className={tabClassName}
								data-workspace-id={id}
								{...readDataUiFn({
									dataUi: "EditorWorkspaceTab",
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
			</nav>
			{onRefreshFn === undefined ? null : (
				<Tooltip
					content={refreshTooltip}
					placement="right"
				>
					<Button
						className="mt-auto size-11 min-h-0 shrink-0 border-transparent bg-transparent p-0 shadow-none hover:border-transparent hover:bg-surface-raised"
						data-ui="EditorProjectRefresh"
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
					className="size-11 min-h-0 shrink-0 border-transparent bg-transparent p-0 shadow-none hover:border-transparent hover:bg-surface-raised"
					data-ui="EditorExit"
					disabled={exitDisabled}
					cursorIntent={exitPending ? "progress" : undefined}
					onClick={onExitFn}
				>
					<LogOut className="size-5" />
				</Button>
			</Tooltip>
		</aside>
	);
};
