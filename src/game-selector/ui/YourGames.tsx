import { useMatchRoute } from "@tanstack/react-router";
import {
	FileJson2,
	FilePlus2,
	PackageOpen,
	RefreshCw,
	FolderKanban,
	ArrowUp,
	type LucideIcon,
} from "lucide-react";
import { type ReactNode, useEffect, useState } from "react";
import { motion } from "motion/react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectDeleteDialog } from "~/project-authoring/ui/ProjectDeleteDialog";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { useGameDirectorySelectorActions } from "~/game-selector/ui/useGameDirectorySelectorActions";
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
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

interface YourGamesProps {
	readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly projectCatalogError?: unknown;
}

type Collection = "games" | "projects";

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
		className="absolute inset-x-0 top-0 bottom-14 flex min-h-0 flex-col rounded-4xl border border-line bg-surface p-[var(--ak-panel-padding)] shadow-panel transition-[translate,scale,background-color] duration-[300ms,300ms,180ms] ease-[ease] data-[ui-active=true]:z-2 data-[ui-active=false]:z-1 data-[ui-active=false]:translate-y-14 data-[ui-active=false]:scale-x-96 data-[ui-active=false]:p-0 data-[ui-active=false]:hover:translate-y-13 data-[ui-active=false]:hover:scale-x-97 data-[ui-active=false]:hover:bg-surface-raised"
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
				className="absolute inset-x-0 bottom-0 flex h-14 cursor-pointer items-center justify-center gap-2.5 rounded-[inherit] border-0 bg-transparent p-0 text-sm font-semibold text-accent"
				data-ui="YourGamesPanelSwitch"
				onClick={onSelectFn}
			>
				{collection === "projects" ? (
					<FolderKanban className="size-5" />
				) : (
					<PackageOpen className="size-5" />
				)}
				<Tx label={collection === "projects" ? "Editor projects" : "My Games"} />
				<span className="text-xs text-subtle">{collection === "projects" ? "E" : "G"}</span>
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
		<motion.div
			layout="position"
			initial={false}
			transition={{
				layout: {
					duration: 0.45,
					ease: [
						0.22,
						1,
						0.36,
						1,
					],
				},
			}}
			className="min-w-0"
			data-ui="YourGamesActionCard"
		>
			<Button
				className="h-full min-h-68 w-full flex-col gap-3 rounded-2xl border border-dashed border-line-strong bg-[color-mix(in_srgb,var(--ak-accent)_4%,var(--ak-surface))] shadow-none enabled:hover:border-accent enabled:hover:bg-[color-mix(in_srgb,var(--ak-accent)_10%,var(--ak-surface))]"
				disabled={blocked}
				cursorIntent={blocked ? "progress" : undefined}
				data-ui={dataUi}
				onClick={onClickFn}
			>
				<Icon className="size-10 text-accent" />
				<span className="text-lg">{title}</span>
				<span className="max-w-56 text-xs font-medium text-muted">{description}</span>
			</Button>
		</motion.div>
	);
};

/** Owns launcher actions around independent installed-game and Editor-project panels. */
export const YourGames = ({ projects, projectCatalogError }: YourGamesProps) => {
	const matchRouteFn = useMatchRoute();
	const openingProject = matchRouteFn({
		to: "/desktop/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const [collection, setCollectionFn] = useState<Collection>("games");
	const [createOpen, setCreateOpenFn] = useState(false);
	const [projectToDelete, setProjectToDeleteFn] = useState<Extract<
		ProjectCandidateSchema.Type,
		{
			type: "valid";
		}
	> | null>(null);
	const [deleteRequested, setDeleteRequestedFn] = useState(false);
	const projectActions = useProjectCatalogActions();
	const actions = useGameDirectorySelectorActions({
		externallyBlocked: projectActions.blocked || createOpen || projectToDelete !== null,
	});
	const blocked = actions.blocked;
	useEffect(() => {
		if (projectActions.createCompleted) setCreateOpenFn(false);
	}, [
		projectActions.createCompleted,
	]);
	useSectionShortcuts({
		enabled: !blocked,
		options: [
			{
				shortcut: "g",
				collection: "games",
			},
			{
				shortcut: "e",
				collection: "projects",
			},
		] as const,
		onSelectFn: (option) => setCollectionFn(option.collection),
	});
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

	const editorAvailable = SerakkiBuild.mode === "game";
	const activeContent = (
		<>
			<header className="mb-5 flex shrink-0 items-center justify-between gap-4">
				<h1 className="text-2xl font-semibold">
					<Tx label={collection === "games" ? "My Games" : "Editor projects"} />
				</h1>
				{collection === "games" || editorAvailable ? (
					<div className="flex items-center gap-4 text-sm">
						<LinkButton
							disabled={blocked}
							cursorIntent={blocked ? "progress" : undefined}
							className="inline-flex items-center gap-1.5"
							onClick={
								collection === "games"
									? actions.refreshGamesFn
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
						openingProjectId={openingProject ? openingProject.projectId : undefined}
						collection={collection}
						blocked={blocked}
						projects={visibleProjects}
						state={actions.state}
						importCard={actions.importCard}
						actionCards={
							collection === "games" ? (
								actions.canImport && (
									<CatalogActionCard
										icon={PackageOpen}
										title={<Tx label="Add a game" />}
										description={<Tx label="My Games import description" />}
										blocked={blocked}
										dataUi="YourGamesGameDirectoryImport"
										onClickFn={() => void actions.uploadFn()}
									/>
								)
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
						onRemoveGameDirectoryFn={actions.removeGameDirectoryFn}
					/>
				</Scrollable>
			)}
		</>
	);

	return (
		<LauncherPageLayout page="games">
			<div
				className="flex h-full min-h-0 flex-col gap-4"
				data-ui="GameDirectorySelector"
			>
				<div
					className="relative min-h-0 flex-1 pb-14"
					data-ui="YourGamesDeck"
				>
					{(
						[
							"games",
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
		</LauncherPageLayout>
	);
};
