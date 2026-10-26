import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { ModalStyle } from "~/ui/constant/ModalStyle";
import { Markdown } from "~/ui/ui/Markdown";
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
import { type ReactNode } from "react";
import { motion } from "motion/react";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useProjectCatalogDialogsController } from "~/project-authoring/ui/useProjectCatalogDialogsController";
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
import { Status } from "~/ui/ui/Status";
import { useYourGamesCollectionController } from "~/game-selector/ui/useYourGamesCollectionController";

const GameCatalogPanel = ({
	active,
	collection,
	blocked,
	onSelectFn,
	children,
}: {
	readonly active: boolean;
	readonly collection: useYourGamesCollectionController.Collection;
	readonly blocked: boolean;
	readonly onSelectFn: () => void;
	readonly children: ReactNode;
}) => {
	const { translate } = useGameTranslation();
	return (
		<section
			className={`${ModalStyle.panel} absolute inset-x-0 top-0 bottom-14 flex min-h-0 flex-col p-[var(--ak-panel-padding)] transition-[translate,scale,background-color] duration-[300ms,300ms,180ms] ease-[ease] data-[ui-active=true]:z-2 data-[ui-active=false]:z-1 data-[ui-active=false]:translate-y-14 data-[ui-active=false]:scale-x-96 data-[ui-active=false]:p-0 data-[ui-active=false]:hover:translate-y-13 data-[ui-active=false]:hover:scale-x-97 data-[ui-active=false]:hover:bg-surface-raised`}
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
					data-action={
						collection === "projects" ? "show studio projects" : "show my games"
					}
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
					{collection === "projects"
						? translate("Studio projects")
						: translate("My Games")}
					<span className="text-xs text-subtle">
						{collection === "projects" ? "E" : "G"}
					</span>
					<ArrowUp className="size-4" />
				</button>
			)}
		</section>
	);
};

const CatalogActionCard = ({
	action,
	icon,
	title,
	description,
	blocked,
	dataUi,
	onClickFn,
}: {
	readonly action: string;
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
				data-action={action}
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

/** Owns launcher actions around independent installed-game and Studio-project panels. */
export const YourGames = () => {
	const { translate } = useGameTranslation();

	const matchRouteFn = useMatchRoute();
	const openingProject = matchRouteFn({
		to: "/desktop/studio/$projectId",
		pending: true,
		fuzzy: true,
		includeSearch: false,
	});
	const projectActions = useProjectCatalogActions();
	const dialogs = useProjectCatalogDialogsController({
		error: projectActions.error,
		readProjectBlockedFn: projectActions.readBlockedFn,
		createProjectFn: projectActions.createProjectFn,
		deleteProjectFn: projectActions.deleteProjectFn,
	});
	const actions = useGameDirectorySelectorActions({
		externallyBlocked: projectActions.blocked || dialogs.open,
		readExternallyBlockedFn: dialogs.readBlockedFn,
	});
	const blocked = actions.blocked;
	const controls = useYourGamesCollectionController({
		blocked,
		readBlockedFn: actions.readBlockedFn,
		refreshGamesFn: actions.refreshGamesFn,
		refreshProjectsFn: projectActions.refreshProjectsFn,
		uploadFn: actions.uploadFn,
		removeGameDirectoryFn: actions.removeGameDirectoryFn,
		importJsonDirectoryFn: projectActions.importJsonDirectoryFn,
		dismissInvalidProjectFn: projectActions.dismissInvalidProjectFn,
		openProjectFolderFn: projectActions.openProjectFolderFn,
	});
	const collection = controls.collection;
	const visibleProjects = projectActions.projects.filter((candidate) =>
		candidate.type === "invalid"
			? !projectActions.dismissedProjectRoots.has(candidate.root)
			: !projectActions.deletedProjectIds.has(candidate.project.projectId),
	);

	const studioAvailable = SerakkiBuild.mode === "game";
	const activeContent = (
		<>
			<header className="mb-5 flex shrink-0 items-center justify-between gap-4">
				<h1 className="text-2xl font-semibold">
					{collection === "games" ? translate("My Games") : translate("Studio projects")}
				</h1>
				{collection === "games" || studioAvailable ? (
					<div className="flex items-center gap-4 text-sm">
						<LinkButton
							data-action={`refresh ${collection}`}
							disabled={blocked}
							cursorIntent={blocked ? "progress" : undefined}
							className="inline-flex items-center gap-1.5"
							onClick={controls.refreshFn}
						>
							<RefreshCw className="size-4" />
							{translate("Refresh")}
						</LinkButton>
					</div>
				) : null}
			</header>
			{actions.actionError === undefined ? null : (
				<p className="mb-3 text-sm text-danger">{String(actions.actionError)}</p>
			)}
			{collection === "projects" && studioAvailable ? (
				<>
					{projectActions.error === undefined ? null : (
						<p className="mb-3 text-sm text-danger">{String(projectActions.error)}</p>
					)}
					{projectActions.projectRefreshError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							{translate("Recent projects could not be refreshed.")}
						</p>
					)}
					{projectActions.projectCatalogError === undefined ? null : (
						<p className="mb-3 text-sm text-danger">
							{translate("Studio projects could not be loaded.")}{" "}
							{String(projectActions.projectCatalogError)}
						</p>
					)}
				</>
			) : null}
			{collection === "projects" && !studioAvailable ? (
				<Status
					dataUi="YourGamesStudioStatus"
					icon={FolderKanban}
					size="large"
					variant="flat"
					title={translate("Available in full Serakki")}
					description={
						<Markdown>
							{translate(
								"Make your own games, shape their economies, and share them as **Games**.\n",
							)}
						</Markdown>
					}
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
						readBlockedFn={controls.readBlockedFn}
						projects={visibleProjects}
						state={actions.state}
						importCard={actions.importCard}
						actionCards={
							collection === "games" ? (
								actions.canImport && (
									<CatalogActionCard
										action="import game"
										icon={PackageOpen}
										title={translate("Add a game")}
										description={translate(
											"Choose a game project folder to play",
										)}
										blocked={blocked}
										dataUi="YourGamesGameDirectoryImport"
										onClickFn={controls.uploadFn}
									/>
								)
							) : (
								<>
									<CatalogActionCard
										action="create project"
										icon={FilePlus2}
										title={translate("Make a new game")}
										description={translate(
											"Start from scratch and make it yours",
										)}
										blocked={blocked}
										dataUi="YourGamesProjectCreateOpen"
										onClickFn={() =>
											dialogs.openCreateFn(controls.readBlockedFn)
										}
									/>
									{controls.importJsonDirectoryFn === undefined ? null : (
										<CatalogActionCard
											action="open project folder"
											icon={FileJson2}
											title={translate("Open your project")}
											description={translate(
												"Jump back into a game you're making",
											)}
											blocked={blocked}
											dataUi="YourGamesOpenProjectFolder"
											onClickFn={controls.importJsonDirectoryFn}
										/>
									)}
								</>
							)
						}
						onDeleteProjectFn={(candidate) =>
							dialogs.openDeleteFn(candidate, controls.readBlockedFn)
						}
						onDismissInvalidProjectFn={controls.dismissInvalidProjectFn}
						onOpenProjectFolderFn={controls.openProjectFolderFn}
						onRemoveGameDirectoryFn={controls.removeGameDirectoryFn}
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
							onSelectFn={() => controls.selectCollectionFn(panel)}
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
						{translate("Back")}
					</BackButton>
				</footer>
			</div>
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
		</LauncherPageLayout>
	);
};
