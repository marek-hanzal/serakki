import { match, P } from "ts-pattern";
import {
	FileJson2,
	FilePlus2,
	FolderOpen,
	PackageOpen,
	RefreshCw,
	FolderKanban,
	ArrowUp,
	type LucideIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { ProjectCandidate } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectDeleteDialog } from "~/project-authoring/ui/ProjectDeleteDialog";
import { EditorBuildMajorUpdateDialog } from "~/editor-build/ui/EditorBuildMajorUpdateDialog";
import { YourGamesList } from "~/serapack-selector/ui/YourGamesList";
import { useSerapackSelectorActions } from "~/serapack-selector/ui/useSerapackSelectorActions";
import { useYourGamesPlayController } from "~/serapack-selector/ui/useYourGamesPlayController";
import { BackButton } from "~/ui/ui/BackButton";
import { Button } from "~/ui/ui/Button";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { ProjectCreateDialog } from "~/project-authoring/ui/ProjectCreateDialog";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { Mx } from "~/translation/ui/Mx";
import { Status } from "~/ui/ui/Status";
import { Tx } from "~/translation/ui/Tx";

interface YourGamesProps {
	readonly projects: ReadonlyArray<ProjectCandidate>;
	readonly projectCatalogError?: unknown;
}

type Collection = "serapacks" | "projects";

const GameCatalogPanel = ({
	active,
	collection,
	blocked,
	onSelectFn,
	children,
}: {
	readonly active: boolean;
	readonly collection: Collection;
	readonly blocked: boolean;
	readonly onSelectFn: () => void;
	readonly children: ReactNode;
}) => (
	<section
		{...readDataUiFn({
			dataUi: "YourGamesPanel",
			state: {
				active,
				collection,
			},
		})}
	>
		{active ? (
			children
		) : (
			<button
				type="button"
				disabled={blocked}
				data-ui="YourGamesPanelSwitch"
				onClick={onSelectFn}
			>
				{collection === "projects" ? (
					<FolderKanban className="size-5" />
				) : (
					<PackageOpen className="size-5" />
				)}
				<Tx label={collection === "projects" ? "Editor projects" : "My Games"} />
				<ArrowUp className="size-4" />
			</button>
		)}
	</section>
);

const CatalogActionCard = ({
	icon,
	title,
	description,
	blocked,
	dataUi,
	onClickFn,
}: {
	readonly icon: LucideIcon;
	readonly title: ReactNode;
	readonly description: ReactNode;
	readonly blocked: boolean;
	readonly dataUi: string;
	readonly onClickFn: () => void;
}) => {
	const Icon = icon;
	return (
		<Button
			className="flex-col gap-3 rounded-2xl"
			disabled={blocked}
			cursorIntent={blocked ? "progress" : undefined}
			data-ui={dataUi}
			onClick={onClickFn}
		>
			<Icon className="size-10 text-accent" />
			<span className="text-lg">{title}</span>
			<span className="max-w-56 text-xs font-medium text-muted">{description}</span>
		</Button>
	);
};

/** Owns launcher actions around independent installed-game and Editor-project panels. */
export const YourGames = ({ projects, projectCatalogError }: YourGamesProps) => {
	const [collection, setCollectionFn] = useState<Collection>("serapacks");
	const [createOpen, setCreateOpenFn] = useState(false);
	const [projectToDelete, setProjectToDeleteFn] = useState<Extract<
		ProjectCandidate,
		{
			type: "valid";
		}
	> | null>(null);
	const [deleteRequested, setDeleteRequestedFn] = useState(false);
	const projectActions = useProjectCatalogActions();
	const play = useYourGamesPlayController(
		projectActions.blocked || createOpen || projectToDelete !== null,
	);
	const actions = useSerapackSelectorActions({
		externallyBlocked:
			projectActions.blocked || createOpen || projectToDelete !== null || play.blocked,
	});
	const blocked = actions.blocked;
	useEffect(() => {
		if (
			projectToDelete === null ||
			!projectActions.deletedProjectIds.has(projectToDelete.project.projectId)
		)
			return;
		setProjectToDeleteFn(null);
		setDeleteRequestedFn(false);
	}, [
		projectActions.deletedProjectIds,
		projectToDelete,
	]);
	const visibleProjects = projects.filter((candidate) =>
		candidate.type === "invalid"
			? !projectActions.dismissedProjectRoots.has(candidate.root)
			: !projectActions.deletedProjectIds.has(candidate.project.projectId),
	);

	const editorAvailable = SerakkiBuild.SERAKKI_MODE === "game";
	const activeContent = (
		<>
			<header className="mb-5 flex shrink-0 items-center justify-between gap-4">
				<h1 className="text-2xl font-semibold">
					<Tx label={collection === "serapacks" ? "My Games" : "Editor projects"} />
				</h1>
				{collection === "serapacks" || editorAvailable ? (
					<div className="flex items-center gap-4 text-sm">
						{collection === "serapacks" ? (
							<LinkButton
								disabled={blocked}
								cursorIntent={blocked ? "progress" : undefined}
								className="inline-flex items-center gap-1.5"
								onClick={actions.openSerapackDirectoryFn}
							>
								<FolderOpen className="size-4" />
								<Tx label="Open Serapack folder" />
							</LinkButton>
						) : null}
						<LinkButton
							disabled={blocked}
							cursorIntent={blocked ? "progress" : undefined}
							className="inline-flex items-center gap-1.5"
							onClick={
								collection === "serapacks"
									? actions.refreshSerapacksFn
									: () => void projectActions.refreshProjectsFn()
							}
						>
							<RefreshCw className="size-4" />
							<Tx label="Refresh" />
						</LinkButton>
					</div>
				) : null}
			</header>
			{actions.actionError === undefined ? null : (
				<p className="mb-3 text-sm text-danger">{String(actions.actionError)}</p>
			)}
			{collection === "projects" && editorAvailable ? (
				<>
					{projectActions.error === undefined ? null : (
						<p className="mb-3 text-sm text-danger">{String(projectActions.error)}</p>
					)}
					{projectActions.projectRefreshError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							<Tx label="Recent projects could not be refreshed." />
						</p>
					)}
					{play.error === undefined || play.majorUpdate !== undefined ? null : (
						<p className="mb-3 text-sm text-danger">{String(play.error)}</p>
					)}
					{projectCatalogError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							<Tx label="Editor projects could not be loaded." />{" "}
							{String(projectCatalogError)}
						</p>
					)}
				</>
			) : null}
			{collection === "projects" && !editorAvailable ? (
				<Status
					dataUi="YourGamesEditorStatus"
					icon={FolderKanban}
					size="large"
					variant="flat"
					title={<Tx label="Available in full Serakki" />}
					description={<Mx label="My Games Editor description" />}
				/>
			) : (
				<Scrollable
					className="min-h-0 flex-1 overflow-x-hidden"
					data-ui="YourGamesRowsScroll"
				>
					<YourGamesList
						collection={collection}
						blocked={blocked}
						pendingProjectId={play.pendingProjectId}
						projects={visibleProjects}
						state={actions.state}
						actionCards={
							collection === "serapacks" ? (
								<CatalogActionCard
									icon={PackageOpen}
									title={<Tx label="Add a game" />}
									description={<Tx label="My Games import description" />}
									blocked={blocked}
									dataUi="YourGamesSerapackImport"
									onClickFn={() => void actions.uploadFn()}
								/>
							) : (
								<>
									<CatalogActionCard
										icon={FilePlus2}
										title={<Tx label="Make a new game" />}
										description={<Tx label="My Games create description" />}
										blocked={blocked}
										dataUi="YourGamesProjectCreateOpen"
										onClickFn={() => setCreateOpenFn(true)}
									/>
									{projectActions.importJsonDirectoryFn === undefined ? null : (
										<CatalogActionCard
											icon={FileJson2}
											title={<Tx label="Open your project" />}
											description={<Tx label="My Games open description" />}
											blocked={blocked}
											dataUi="YourGamesOpenProjectFolder"
											onClickFn={projectActions.importJsonDirectoryFn}
										/>
									)}
								</>
							)
						}
						onDeleteProjectFn={(candidate) => {
							setDeleteRequestedFn(false);
							setProjectToDeleteFn(candidate);
						}}
						onDismissInvalidProjectFn={projectActions.dismissInvalidProjectFn}
						onOpenProjectFolderFn={projectActions.openProjectFolderFn}
						onPlayProjectFn={play.playProjectFn}
						onRemoveSerapackFn={actions.removeSerapackFn}
					/>
				</Scrollable>
			)}
		</>
	);

	return (
		<LauncherPageLayout page="serapacks">
			<div
				className="flex h-full min-h-0 flex-col gap-4"
				data-ui="SerapackSelector"
			>
				<div data-ui="YourGamesDeck">
					{(
						[
							"serapacks",
							"projects",
						] as const
					).map((panel) => (
						<GameCatalogPanel
							key={panel}
							active={collection === panel}
							collection={panel}
							blocked={blocked}
							onSelectFn={() => setCollectionFn(panel)}
						>
							{activeContent}
						</GameCatalogPanel>
					))}
				</div>
				<footer className="flex shrink-0 justify-center">
					<BackButton
						cursorIntent={blocked ? "progress" : undefined}
						disabled={blocked}
						onClick={actions.requestMainMenuFn}
					>
						<Tx label="Back" />
					</BackButton>
				</footer>
			</div>
			{createOpen ? (
				<ProjectCreateDialog
					error={projectActions.error}
					pending={projectActions.active === "create"}
					onCancelFn={() => setCreateOpenFn(false)}
					onCreateFn={projectActions.createProjectFn}
				/>
			) : null}
			{projectToDelete === null ? null : (
				<ProjectDeleteDialog
					error={deleteRequested ? projectActions.error : undefined}
					ownership={projectToDelete.ownership}
					pending={projectActions.active === "delete-project"}
					project={projectToDelete.project}
					onCancelFn={() => {
						setDeleteRequestedFn(false);
						setProjectToDeleteFn(null);
					}}
					onConfirmFn={() => {
						setDeleteRequestedFn(true);
						projectActions.deleteProjectFn(projectToDelete.project.projectId);
					}}
				/>
			)}
			{play.majorUpdate === undefined ? null : (
				<EditorBuildMajorUpdateDialog
					confirmation={play.majorUpdate.confirmation}
					error={match(play.error)
						.with(undefined, () => undefined)
						.with(P.instanceOf(Error), (error) => error.message)
						.otherwise((error) => String(error))}
					pending={play.pendingProjectId !== undefined}
					onCancelFn={play.cancelMajorUpdateFn}
					onConfirmFn={() => void play.confirmMajorUpdateFn()}
				/>
			)}
		</LauncherPageLayout>
	);
};
