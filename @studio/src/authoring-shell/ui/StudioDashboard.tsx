import { formatForDisplay } from "@tanstack/react-hotkeys";
import { ArrowRight } from "lucide-react";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioWorkspaceGroups } from "~studio/authoring-shell/constant/StudioWorkspaceGroups";
import { useStudioAvailableWorkspaces } from "~studio/authoring-shell/ui/useStudioAvailableWorkspaces";
import { useStudioShellNavigation } from "~studio/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~studio/studio-control/ui/ButtonLink";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Scrollable } from "~/primitive/ui/Scrollable";

/** A project-scoped directory; destinations and host availability stay with the Shell. */
export const StudioDashboard = () => {
	const project = useStudioProject();
	const entry = useStudioEntry();
	const navigation = useStudioShellNavigation();
	const workspaces = useStudioAvailableWorkspaces();
	const board = workspaces.find(({ id }) => id === "board");
	return (
		<Scrollable
			className="h-full"
			data-ui="StudioDashboard"
		>
			<div className="mx-auto flex min-h-full w-full max-w-7xl flex-col px-10 py-10">
				<header className="flex min-w-0 items-center justify-between gap-10 border-b border-line pb-8">
					<div className="min-w-0">
						<h1
							className="truncate text-4xl font-semibold tracking-tight"
							title={project.title}
						>
							{project.title}
						</h1>
					</div>
					{board === undefined ? null : (
						<ButtonLink
							data-action="open workspace board"
							from={entry}
							to={board.to}
							params={{
								projectId: project.projectId,
							}}
							disabled={!navigation.enabled}
							onClick={(event) => {
								if (!navigation.canNavigateFn()) event.preventDefault();
							}}
							className="shrink-0 gap-3 rounded-2xl border-line bg-surface-raised px-5 py-4 text-accent shadow-none hover:border-accent hover:bg-selection"
						>
							<board.icon className="size-5" />
							Open Board
							<ArrowRight className="size-4" />
						</ButtonLink>
					)}
				</header>
				<div className="grid grid-cols-4 gap-8 py-8">
					{StudioWorkspaceGroups.map((group) => (
						<section
							key={group.id}
							className="min-w-0"
						>
							<h2 className="mb-3 px-3 text-xs font-semibold tracking-widest text-subtle uppercase">
								{group.label}
							</h2>
							<div className="grid gap-1">
								{group.links.map(({ id, description }) => {
									const workspace = workspaces.find(
										(candidate) => candidate.id === id,
									);
									if (workspace === undefined) return null;
									const Icon = workspace.icon;
									return (
										<LinkButtonLink
											key={id}
											data-action={`open workspace ${id}`}
											from={entry}
											to={workspace.to}
											params={{
												projectId: project.projectId,
											}}
											disabled={!navigation.enabled}
											onClick={(event) => {
												if (!navigation.canNavigateFn())
													event.preventDefault();
											}}
											className="group flex min-w-0 items-start gap-3 rounded-xl px-3 py-3 text-left text-foreground transition-colors hover:bg-surface-raised hover:text-foreground hover:no-underline"
											title={formatForDisplay(workspace.shortcut)}
										>
											<Icon className="mt-0.5 size-5 shrink-0 text-muted transition-colors group-hover:text-accent" />
											<span className="min-w-0 flex-1">
												<span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
													<span className="text-sm font-semibold">
														{workspace.label}
													</span>
													<kbd className="font-sans text-[0.625rem] font-medium text-subtle">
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
						</section>
					))}
				</div>
			</div>
		</Scrollable>
	);
};
