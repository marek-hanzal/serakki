import { formatForDisplay } from "@tanstack/react-hotkeys";
import { ArrowRight } from "lucide-react";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioWorkspaceRoutes } from "~/authoring-shell/constant/StudioWorkspaceRoutes";
import { useStudioAvailableWorkspaces } from "~/authoring-shell/ui/useStudioAvailableWorkspaces";
import { useStudioShellNavigation } from "~/authoring-shell/ui/useStudioShellNavigation";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { Scrollable } from "~/ui/ui/Scrollable";

const groups = [
	{
		title: "Game",
		links: [
			{
				id: "items",
				description: "Objects, Lines & interactions",
			},
			{
				id: "spaces",
				description: "Rooms & starting layouts",
			},
			{
				id: "atmospheres",
				description: "Lighting & environments",
			},
		],
	},
	{
		title: "Visuals",
		links: [
			{
				id: "materials",
				description: "Surfaces & light response",
			},
			{
				id: "artwork",
				description: "Item & Board artwork",
			},
			{
				id: "images",
				description: "Covers, icons & illustrations",
			},
			{
				id: "cursors",
				description: "Pointers & interaction feedback",
			},
		],
	},
	{
		title: "Audio",
		links: [
			{
				id: "music",
				description: "Your music library",
			},
			{
				id: "playlists",
				description: "Music for every Space",
			},
			{
				id: "sfx",
				description: "Sounds that bring it to life",
			},
		],
	},
	{
		title: "Project",
		links: [
			{
				id: "project",
				description: "Identity, rules & defaults",
			},
			{
				id: "notes",
				description: "Ideas & reminders",
			},
			{
				id: "mcp",
				description: "Connect your authoring tools",
			},
			{
				id: "build",
				description: "Validate & build a Serapack",
			},
			{
				id: "export",
				description: "Take your project with you",
			},
		],
	},
] as const satisfies ReadonlyArray<{
	readonly title: string;
	readonly links: ReadonlyArray<{
		readonly id: StudioWorkspaceRoutes.Id;
		readonly description: string;
	}>;
}>;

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
							title={formatForDisplay(board.shortcut)}
						>
							<board.icon className="size-5" />
							Open Board
							<ArrowRight className="size-4" />
						</ButtonLink>
					)}
				</header>
				<div className="grid grid-cols-4 gap-8 py-8">
					{groups.map((group) => (
						<section
							key={group.title}
							className="min-w-0"
						>
							<h2 className="mb-3 px-3 text-xs font-semibold tracking-widest text-subtle uppercase">
								{group.title}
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
												<span className="block text-sm font-semibold">
													{workspace.label}
												</span>
												<span className="mt-1 block text-xs leading-relaxed text-muted">
													{description}
												</span>
											</span>
											<ArrowRight className="mt-1 size-3.5 shrink-0 text-accent opacity-0 transition-opacity group-hover:opacity-100" />
										</LinkButtonLink>
									);
								})}
							</div>
						</section>
					))}
				</div>
				<footer className="mt-auto flex items-center justify-between gap-4 border-t border-line pt-5 text-xs text-subtle">
					<span
						className="min-w-0 truncate"
						title={project.projectId}
					>
						{project.projectId}
					</span>
					<span className="shrink-0">
						{formatForDisplay(StudioWorkspaceRoutes[0].shortcut)}{" "}
						<span className="ml-2">Back to Dashboard</span>
					</span>
				</footer>
			</div>
		</Scrollable>
	);
};
