import { useCallback } from "react";
import { useProjectCatalogControls } from "~studio/project-authoring/ui/useProjectCatalogControls";
import { ArrowLeft, FileJson2, FilePlus2, FolderKanban, RefreshCw } from "lucide-react";
import { useMatchRoute } from "@tanstack/react-router";
import { useProjectCatalogActions } from "~studio/project-authoring/ui/useProjectCatalogActions";
import { useProjectCatalogDialogsController } from "~studio/project-authoring/ui/useProjectCatalogDialogsController";
import { ProjectCreateDialog } from "~studio/project-authoring/ui/ProjectCreateDialog";
import { ProjectDeleteDialog } from "~studio/project-authoring/ui/ProjectDeleteDialog";
import { YourProjectsList } from "~studio/project-authoring/ui/YourProjectsList";
import { MenuStyle } from "~studio/ui/constant/MenuStyle";
import { LinkButton } from "~studio/ui/ui/LinkButton";
import { PrimaryButton } from "~studio/ui/ui/PrimaryButton";
import { Scrollable } from "~studio/ui/ui/Scrollable";
import { LauncherPageLayout } from "~studio/launcher/ui/LauncherPageLayout";
import { LauncherHero } from "~studio/launcher/ui/LauncherHero";

/** Studio's catalog retains project cards and source-owned file operations. */
export const YourProjects = () => {
	const actions = useProjectCatalogActions();
	const dialogs = useProjectCatalogDialogsController({
		error: actions.error,
		readProjectBlockedFn: actions.readBlockedFn,
		createProjectFn: actions.createProjectFn,
		deleteProjectFn: actions.deleteProjectFn,
	});
	const matchRouteFn = useMatchRoute();
	const opening = matchRouteFn({
		to: "/desktop/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const readAdmissionBlockedFn = useCallback(
		() => actions.readBlockedFn() || dialogs.readBlockedFn(),
		[
			actions.readBlockedFn,
			dialogs.readBlockedFn,
		],
	);
	const controls = useProjectCatalogControls({
		readBlockedFn: readAdmissionBlockedFn,
		refreshProjectsFn: actions.refreshProjectsFn,
		importJsonDirectoryFn: actions.importJsonDirectoryFn,
		dismissInvalidProjectFn: actions.dismissInvalidProjectFn,
		openProjectFolderFn: actions.openProjectFolderFn,
	});
	const readBlockedFn = controls.readBlockedFn;
	const blocked = actions.blocked || dialogs.open || controls.blocked || Boolean(opening);
	const projects = actions.projects.filter((candidate) =>
		candidate.type === "invalid"
			? !actions.dismissedProjectRoots.has(candidate.root)
			: !actions.deletedProjectIds.has(candidate.project.projectId),
	);
	return (
		<LauncherPageLayout
			page="projects"
			foregroundOverlay={
				<div className="pointer-events-auto">
					{dialogs.createDialog === null ? null : (
						<ProjectCreateDialog
							error={dialogs.createDialog.error}
							pending={dialogs.createDialog.pending}
							onCancelFn={dialogs.createDialog.onCancelFn}
							onCreateFn={dialogs.createDialog.onCreateFn}
						/>
					)}
					{dialogs.deleteDialog === null ? null : (
						<ProjectDeleteDialog
							error={dialogs.deleteDialog.error}
							ownership={dialogs.deleteDialog.candidate.ownership}
							pending={dialogs.deleteDialog.pending}
							project={dialogs.deleteDialog.candidate.project}
							onCancelFn={dialogs.deleteDialog.onCancelFn}
							onConfirmFn={dialogs.deleteDialog.onConfirmFn}
						/>
					)}
				</div>
			}
			hero={
				<aside
					className="flex h-full min-h-0 flex-col gap-8 py-4"
					data-ui="YourProjectsSidebar"
					style={{
						viewTransitionName: "serakki-launcher-navigation",
					}}
				>
					<LauncherHero compact />
					<div className={`${MenuStyle.action} text-accent`}>
						<FolderKanban className="size-5" />
						My Projects
					</div>
					<LinkButton
						data-action="return to main menu"
						onClick={controls.requestMainMenuFn}
						disabled={blocked}
						className={`${MenuStyle.action} mt-auto`}
					>
						<ArrowLeft className="size-5" />
						Back
					</LinkButton>
				</aside>
			}
		>
			<section
				className="flex h-full min-h-0 flex-col"
				data-ui="ProjectSelector"
			>
				<header className="flex shrink-0 items-center gap-4 border-b border-line/60 px-6 py-5">
					<h1 className="shrink-0 text-2xl font-semibold">My Projects</h1>
					<span className="text-subtle">•</span>
					<div
						className="flex items-center gap-3"
						data-ui="YourProjectsActions"
					>
						<PrimaryButton
							data-action="create project"
							disabled={blocked}
							className="min-h-9 gap-2 px-3 py-2 text-sm shadow-none"
							onClick={() => dialogs.openCreateFn(readBlockedFn)}
						>
							<FilePlus2 className="size-4" />
							Make a new game
						</PrimaryButton>
						{controls.importJsonDirectoryFn === undefined ? null : (
							<LinkButton
								data-action="open project folder"
								disabled={blocked}
								className="inline-flex min-h-9 items-center gap-2 px-3 py-2 text-sm text-muted"
								onClick={controls.importJsonDirectoryFn}
							>
								<FileJson2 className="size-4" />
								Open your project
							</LinkButton>
						)}
					</div>
					<LinkButton
						data-action="refresh projects"
						disabled={blocked}
						className="ml-auto inline-flex gap-2 px-3 py-2 text-sm text-muted"
						onClick={controls.refreshFn}
					>
						<RefreshCw className="size-4" />
						Refresh
					</LinkButton>
				</header>
				{[
					actions.error,
					actions.projectRefreshError,
					actions.projectCatalogError,
					controls.error,
				].map((error, index) =>
					error === undefined ? null : (
						<p
							key={index}
							className="mx-6 mt-3 text-sm text-danger"
						>
							{String(error)}
						</p>
					),
				)}
				<Scrollable
					className="min-h-0 flex-1 overflow-x-hidden px-6 pb-6 pt-4"
					data-ui="YourProjectsRowsScroll"
				>
					<YourProjectsList
						blocked={blocked}
						readBlockedFn={readBlockedFn}
						projects={projects}
						openingProjectId={opening ? opening.projectId : undefined}
						onDeleteProjectFn={(candidate) =>
							dialogs.openDeleteFn(candidate, readBlockedFn)
						}
						onDismissInvalidProjectFn={controls.dismissInvalidProjectFn}
						onOpenProjectFolderFn={controls.openProjectFolderFn}
					/>
				</Scrollable>
			</section>
		</LauncherPageLayout>
	);
};
