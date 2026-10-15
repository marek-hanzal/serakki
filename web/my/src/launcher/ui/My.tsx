import { FilePlus2, FolderKanban, PackageOpen, RefreshCw } from "lucide-react";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";
import { LauncherPageLayout } from "~/launcher/ui/LauncherPageLayout";
import { MainMenu } from "~/launcher/ui/MainMenu";
import type { GameDirectoryCatalog } from "~/game-catalog/service/GameDirectoryCatalog";
import { YourGamesList } from "~/game-selector/ui/YourGamesList";
import { ProjectCreateDialog } from "~/project-authoring/ui/ProjectCreateDialog";
import { Button, ButtonLink, PrimaryButtonLink } from "~/ui/ui/Button";
import { BackButton } from "~/ui/ui/BackButton";
import { LinkButton } from "~/ui/ui/LinkButton";
import { Scrollable } from "~/ui/ui/Scrollable";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readGameHrefFn, readProjectHrefFn } from "../config/myTargets";
import { useMyController } from "./useMyController";
import { SignOutButton } from "~/authentication/ui/SignOutButton";
import type { BrowserAuth } from "~/authentication/type/BrowserAuth";

const navigation: YourGamesList.Navigation = {
	gameHrefFn: readGameHrefFn,
	projectHrefFn: readProjectHrefFn,
};

/** Composes the native launcher and catalog presentation over this document's HTTP projections. */
export const My = ({ signOutFx }: { readonly signOutFx: BrowserAuth["signOutFx"] }) => {
	const controller = useMyController();
	const { catalog, page, pending } = controller;
	const packageId = catalog?.packageId;
	const gameAvailable =
		packageId !== undefined && packageId !== null && catalog?.saveError === undefined;
	const error = controller.error ?? catalog?.gameError ?? catalog?.saveError;
	const missingCatalogState: GameDirectoryCatalog.State =
		controller.error === undefined
			? {
					type: "loading",
				}
			: {
					type: "failed",
					error: controller.error,
				};
	const loadedCatalogState: GameDirectoryCatalog.State =
		catalog?.gameError === undefined
			? {
					type: "ready",
					games: catalog?.games ?? [],
				}
			: {
					type: "failed",
					error: catalog.gameError,
				};
	const catalogState = catalog === undefined ? missingCatalogState : loadedCatalogState;
	return (
		<>
			<LauncherPageLayout page={page === "main-menu" ? "main-menu" : "games"}>
				{page === "main-menu" ? (
					<MainMenu
						gameAvailable={gameAvailable}
						catalogPending={catalog === undefined && controller.error === undefined}
						saves={catalog?.saves ?? []}
						renderGameLinkFn={({ children, className, newGame, primary }) => {
							if (packageId === undefined || packageId === null) return null;
							const Link = primary ? PrimaryButtonLink : ButtonLink;
							return (
								<Link
									to={readGameHrefFn(packageId, newGame)}
									reloadDocument
									preload={false}
									className={className}
								>
									{children}
								</Link>
							);
						}}
					>
						<Button
							className="main-menu-tinted-action rounded-xl gap-2"
							onClick={() => controller.selectPageFn("games")}
							disabled={pending}
						>
							<PackageOpen className="size-5" /> My Games
						</Button>
						<Button
							className="main-menu-tinted-action rounded-xl gap-2"
							onClick={() => controller.selectPageFn("projects")}
							disabled={pending}
						>
							<FolderKanban className="size-5" /> Editor projects
						</Button>
						<div className="flex items-center justify-center gap-4 text-xs text-subtle">
							<span>v{SerakkiAppVersion}</span>
							<SignOutButton signOutFx={signOutFx} />
							<LinkButton
								onClick={() => void controller.refreshFn()}
								disabled={pending}
							>
								Refresh
							</LinkButton>
							<a
								className="text-accent hover:underline"
								href="https://serakki.dev"
								target="_blank"
								rel="noreferrer"
							>
								About Serakki
							</a>
						</div>
						{error === undefined ? null : (
							<p className="text-sm text-danger">{String(error)}</p>
						)}
					</MainMenu>
				) : (
					<div
						className="flex min-h-0 flex-1 flex-col rounded-2xl border border-line bg-surface p-[var(--ak-panel-padding)] shadow-2xl"
						data-ui="MyCatalog"
					>
						<header className="mb-5 flex shrink-0 items-center justify-between gap-4">
							<h1 className="text-2xl font-semibold">
								{page === "games" ? "My Games" : "Editor projects"}
							</h1>
							<LinkButton
								className="inline-flex items-center gap-1.5"
								disabled={pending}
								onClick={() => void controller.refreshFn()}
							>
								<RefreshCw className="size-4" /> Refresh
							</LinkButton>
						</header>
						<div data-ui="MyCatalogTabs">
							{(
								[
									"games",
									"projects",
								] as const
							).map((collection) => (
								<Button
									key={collection}
									disabled={pending}
									onClick={() => controller.selectPageFn(collection)}
									{...readDataUiFn({
										dataUi: "MyCatalogTab",
										state: {
											active: page === collection,
										},
									})}
								>
									{collection === "games" ? "My Games" : "Editor projects"}
								</Button>
							))}
						</div>
						{page !== "games" || error === undefined ? null : (
							<p className="mb-3 text-sm text-danger">{String(error)}</p>
						)}
						{page === "projects" && catalog?.projectError !== undefined ? (
							<p className="mb-3 text-sm text-danger">
								{String(catalog.projectError)}
							</p>
						) : null}
						<Scrollable
							className="min-h-0 flex-1 overflow-x-hidden"
							data-ui="YourGamesRowsScroll"
						>
							<YourGamesList
								collection={page}
								blocked={pending || controller.createOpen}
								projects={catalog?.projects ?? []}
								state={catalogState}
								importCard={null}
								navigation={navigation}
								actionCards={
									page === "projects" ? (
										<div className="your-games-action-card">
											<Button
												className="flex-col gap-3 rounded-2xl"
												disabled={pending}
												onClick={controller.openCreateFn}
												data-ui="MyCreateProject"
											>
												<FilePlus2 className="size-10 text-accent" />
												<span className="text-lg">Create project</span>
											</Button>
										</div>
									) : null
								}
							/>
						</Scrollable>
						<div className="mt-5 flex shrink-0 justify-center">
							<BackButton
								disabled={pending}
								onClick={() => controller.selectPageFn("main-menu")}
							>
								Main menu
							</BackButton>
						</div>
					</div>
				)}
			</LauncherPageLayout>
			{controller.createOpen ? (
				<ProjectCreateDialog
					pending={controller.creating}
					error={controller.createError}
					onCancelFn={controller.closeCreateFn}
					onCreateFn={(id) => void controller.createProjectFn(id)}
				/>
			) : null}
		</>
	);
};
