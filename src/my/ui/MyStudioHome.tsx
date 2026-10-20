import { FilePlus2, FolderKanban, RefreshCw } from "lucide-react";
import { match } from "ts-pattern";
import { EditorSectionNavigation } from "~/authoring-shell/ui/EditorSectionNavigation";
import { EditorSectionPage } from "~/authoring-shell/ui/EditorSectionPage";
import { ProjectCreateDialog } from "~/project-authoring/ui/ProjectCreateDialog";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { PrimaryButton } from "~/ui/ui/PrimaryButton";
import { Status } from "~/ui/ui/Status";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

/** Cloud selection binds the same catalog commands and creation dialog as the desktop launcher. */
export const MyStudioHome = () => {
	const actions = useProjectCatalogActions();
	const create = useExclusiveAction<object>();
	const createOpen = create.active !== null && actions.completedIdentity !== create.active;
	const blocked = actions.blocked || createOpen;
	const statusTitle = match({
		loading: actions.refreshingProjects,
		error: actions.projectCatalogError,
	})
		.with(
			{
				loading: true,
			},
			() => "Loading projects…",
		)
		.with(
			{
				error: undefined,
			},
			() => "No projects yet",
		)
		.otherwise(() => "Projects unavailable");
	const readCreateOpenFn = () => {
		const active = create.readActiveFn();
		return active !== null && actions.completedIdentity !== active;
	};
	const openCreateFn = () => {
		if (actions.readBlockedFn() || readCreateOpenFn()) return;
		const previous = create.readActiveFn();
		if (previous !== null) create.releaseFn(previous);
		create.claimFn({});
	};
	return (
		<EditorSectionPage
			contentClassName="data-[ui-content-mode=scroll]:pb-3"
			header={
				<EditorSectionNavigation
					title={<h1 className="text-base font-semibold">Studio</h1>}
					action={
						<div className="flex items-center gap-4">
							<LinkButton
								data-action="refresh projects"
								disabled={blocked}
								onClick={() => {
									if (!readCreateOpenFn()) actions.refreshProjectsFn();
								}}
							>
								<RefreshCw className="mr-1.5 inline size-4" />
								Refresh
							</LinkButton>
							<PrimaryButton
								data-action="create project"
								disabled={blocked}
								onClick={openCreateFn}
								data-ui="StudioProjectCreate"
							>
								<FilePlus2 className="size-4" />
								Create project
							</PrimaryButton>
						</div>
					}
				/>
			}
		>
			<div data-ui="MyStudioHome">
				{actions.projectRefreshError === undefined ? null : (
					<p className="mb-3 text-danger">
						Projects could not be loaded. Refresh to try again.
					</p>
				)}
				{actions.error === undefined || createOpen ? null : (
					<p className="mb-3 text-danger">{String(actions.error)}</p>
				)}
				{actions.projects.length === 0 ? (
					<Status
						dataUi="StudioProjectsStatus"
						icon={actions.refreshingProjects ? RefreshCw : FolderKanban}
						iconSpin={actions.refreshingProjects}
						title={statusTitle}
						description={
							actions.projectCatalogError === undefined
								? "Create a project to start building your game."
								: "Refresh to try again."
						}
						size="large"
						variant="flat"
					/>
				) : (
					<div className="grid grid-cols-3 gap-3">
						{actions.projects.map((candidate) =>
							candidate.type === "invalid" ? (
								<ArtworkCard
									key={candidate.root}
									label={candidate.title}
									artwork={<FolderKanban className="size-12 text-subtle" />}
									description={
										<span className="whitespace-normal text-danger">
											{candidate.validationError}
										</span>
									}
								/>
							) : (
								<ArtworkCard
									key={candidate.project.projectId}
									label={candidate.project.title}
									artwork={<FolderKanban className="size-12 text-subtle" />}
									description={candidate.project.projectId}
									details={
										<LinkButtonLink
											data-action={`open project ${candidate.project.projectId}`}
											to="/my/studio/$projectId/editor/items/list"
											params={{
												projectId: candidate.project.projectId,
											}}
											preload={false}
											disabled={blocked}
											onClick={(event) => {
												if (actions.readBlockedFn() || readCreateOpenFn())
													event.preventDefault();
											}}
											data-ui="StudioProjectOpen"
										>
											Open
										</LinkButtonLink>
									}
								/>
							),
						)}
					</div>
				)}
			</div>
			{!createOpen ? null : (
				<ProjectCreateDialog
					error={actions.request?.identity === create.active ? actions.error : undefined}
					pending={actions.blocked}
					onCancelFn={() => {
						const active = create.readActiveFn();
						if (active !== null && !actions.readBlockedFn()) create.releaseFn(active);
					}}
					onCreateFn={(projectId) => {
						const identity = create.readActiveFn();
						if (identity !== null) actions.createProjectFn(projectId, identity);
					}}
				/>
			)}
		</EditorSectionPage>
	);
};
