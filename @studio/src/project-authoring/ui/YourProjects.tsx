import { ArrowLeft, FileJson2, FilePlus2, FolderKanban, RefreshCw } from "lucide-react";
import { useMatchRoute } from "@tanstack/react-router";
import { useProjectCatalogActions } from "~studio/project-authoring/ui/useProjectCatalogActions";
import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";
import { ProjectDeleteDialog } from "~studio/project-authoring/ui/ProjectDeleteDialog";
import { YourProjectsList } from "~studio/project-authoring/ui/YourProjectsList";
import { MenuStyle } from "~/primitive/constant/MenuStyle";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { PrimaryButton } from "~/primitive/ui/PrimaryButton";
import { Scrollable } from "~/primitive/ui/Scrollable";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { LauncherLogo } from "~/launcher/ui/LauncherLogo";

/** Studio's catalog retains project cards and source-owned file operations. */
export const YourProjects = () => {
	const actions = useProjectCatalogActions();
	const dialogs = actions.dialogs;
	const matchRouteFn = useMatchRoute();
	const opening = matchRouteFn({
		to: "/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const blocked = actions.blocked || Boolean(opening);
	return (
		<LauncherPageLayout
			page="catalog"
			foregroundOverlay={
				<div className="pointer-events-auto">
					{dialogs.createDialog === null ? null : (
						<ProjectIdDialogForm
							key={dialogs.createDialog.initialProjectId}
							error={dialogs.createDialog.error}
							initialProjectId={dialogs.createDialog.initialProjectId}
							pending={dialogs.createDialog.pending}
							onCancelFn={dialogs.createDialog.onCancelFn}
							onSubmitFn={dialogs.createDialog.onCreateFn}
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
			logo={
				<aside
					className="flex h-full min-h-0 flex-col gap-8 py-4"
					data-ui="YourProjectsSidebar"
					style={{
						viewTransitionName: "serakki-launcher-navigation",
					}}
				>
					<LauncherLogo compact />
					<div className={`${MenuStyle.action} text-accent`}>
						<FolderKanban className="size-5" />
						My Projects
					</div>
					<LinkButton
						data-action="return to main menu"
						onClick={actions.requestMainMenuFn}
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
							onClick={dialogs.openCreateFn}
						>
							<FilePlus2 className="size-4" />
							Make a new game
						</PrimaryButton>
						{actions.importJsonDirectoryFn === undefined ? null : (
							<LinkButton
								data-action="open project folder"
								disabled={blocked}
								className="inline-flex min-h-9 items-center gap-2 px-3 py-2 text-sm text-muted"
								onClick={actions.importJsonDirectoryFn}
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
						onClick={actions.refreshFn}
					>
						<RefreshCw className="size-4" />
						Refresh
					</LinkButton>
				</header>
				{actions.errors.map((error, index) =>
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
						readBlockedFn={actions.readBlockedFn}
						projects={actions.projects}
						openingProjectId={opening ? opening.projectId : undefined}
						onDeleteProjectFn={dialogs.openDeleteFn}
						onDismissInvalidProjectFn={actions.dismissInvalidProjectFn}
						onOpenProjectFolderFn={actions.openProjectFolderFn}
					/>
				</Scrollable>
			</section>
		</LauncherPageLayout>
	);
};
