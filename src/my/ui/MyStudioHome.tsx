import { ArrowRight, FolderKanban, LoaderCircle, Plus, RefreshCw, Trash2 } from "lucide-react";
import { Option } from "effect";
import { useMemo } from "react";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { useAtomValue } from "@effect/atom-react";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { useProjectCatalogActions } from "~/project-authoring/ui/useProjectCatalogActions";
import { useProjectCatalogDialogsController } from "~/project-authoring/ui/useProjectCatalogDialogsController";
import { ProjectDeleteDialog } from "~/project-authoring/ui/ProjectDeleteDialog";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";
import { ArtworkCard } from "~/ui/ui/ArtworkCard";
import { ArtworkCardLink } from "~/ui/ui/ArtworkCardLink";
import { LinkButton } from "~/ui/ui/LinkButton";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { createMyStudioProjectIconAtomFn } from "../atom/createMyStudioProjectIconAtomFn";
import { MyDiscordCard } from "./MyDiscordCard";
import { MyGameLayout } from "./MyGameLayout";
import { MyStudioProjectDownload } from "./MyStudioProjectDownload";
import { useMyStudioHomeAdmission } from "./useMyStudioHomeAdmission";

function NewProjectArtwork() {
	return (
		<span className="grid h-48 w-full place-items-center">
			<span className="relative size-28 transition-transform group-hover:scale-105">
				<Plus
					className="absolute inset-0 size-full translate-x-0.5 translate-y-0.5 text-foreground/80"
					strokeWidth={2.5}
				/>
				<Plus
					className="relative size-full text-accent"
					strokeWidth={2.5}
				/>
			</span>
		</span>
	);
}

function ProjectArtwork({ candidate }: { readonly candidate: ProjectCandidateSchema.Type }) {
	const iconAtom = useMemo(
		() => createMyStudioProjectIconAtomFn(candidate),
		[
			candidate,
		],
	);
	const icon = useAtomValue(iconAtom);
	RendererRuntime.runSync(readSettledAsyncResultErrorFx(icon));
	const preview = useGamePreviewController({
		iconUrl: Option.getOrUndefined(AsyncResult.value(icon)),
	});
	return (
		<span className="relative isolate grid h-48 w-full place-items-center">
			{preview.status === "image" ? (
				<MediaImage
					key={preview.key}
					src={preview.url}
					onFailureFn={preview.onFailureFn}
					alt=""
					draggable={false}
					className="size-48 object-contain drop-shadow-artwork"
				/>
			) : (
				<FolderKanban
					className="size-20 text-muted group-hover:text-accent"
					strokeWidth={1.25}
				/>
			)}
		</span>
	);
}

/** Cloud selection binds the existing catalog commands; card media owns only mounted URL leases. */
export const MyStudioHome = () => {
	const actions = useProjectCatalogActions();
	const admission = useMyStudioHomeAdmission({
		blocked: actions.blocked,
		readBlockedFn: actions.readBlockedFn,
	});
	const dialogs = useProjectCatalogDialogsController({
		error: actions.error,
		readProjectBlockedFn: admission.readBlockedFn,
		createProjectFn: actions.createProjectFn,
		deleteProjectFn: actions.deleteProjectFn,
	});
	const blocked = admission.blocked || dialogs.open;
	const projects = actions.projects.filter(
		(candidate) =>
			candidate.type !== "valid" ||
			!actions.deletedProjectIds.has(candidate.project.projectId),
	);
	return (
		<MyGameLayout
			edition="studio"
			contentClassName="block py-10"
		>
			<section
				className="w-full"
				data-ui="MyStudioHome"
			>
				<header className="mb-8 flex items-center justify-between gap-8">
					<h1 className="text-5xl font-bold tracking-tight">
						Your <span className="italic text-accent">workshop.</span>
					</h1>
					<LinkButton
						data-action="refresh projects"
						disabled={blocked}
						className="inline-flex items-center gap-2"
						onClick={() => {
							if (!dialogs.readBlockedFn()) actions.refreshProjectsFn();
						}}
					>
						<RefreshCw className="size-4" /> Refresh
					</LinkButton>
				</header>
				{actions.projectRefreshError === undefined &&
				actions.projectCatalogError === undefined ? null : (
					<p className="mb-5 text-danger">
						Projects could not be loaded. Refresh to try again.
					</p>
				)}
				{actions.error === undefined ? null : (
					<p className="mb-5 text-danger">{String(actions.error)}</p>
				)}
				<div className="grid grid-cols-3 gap-5">
					<ArtworkCardLink
						data-action="create project"
						{...readDataUiFn({
							dataUi: "StudioProjectCreate",
							state: {
								disabled: blocked,
							},
						})}
						to="/my/studio/new"
						preload={false}
						className="border-accent hover:bg-accent/10 data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
						onClick={(event) => {
							if (dialogs.readBlockedFn()) event.preventDefault();
						}}
						label="New project"
						artwork={<NewProjectArtwork />}
						details={<ArrowRight className="mb-1 size-5 shrink-0 text-accent" />}
					/>
					{projects.map((candidate) =>
						candidate.type === "invalid" ? (
							<ArtworkCard
								key={candidate.root}
								label={candidate.title}
								artwork={
									<FolderKanban
										className="size-20 text-subtle"
										strokeWidth={1.25}
									/>
								}
								description={
									<span className="whitespace-normal text-danger">
										{candidate.validationError}
									</span>
								}
							/>
						) : (
							<div
								key={candidate.project.projectId}
								className="relative min-w-0"
								data-ui="MyStudioProject"
							>
								<ArtworkCardLink
									{...readDataUiFn({
										dataUi: "StudioProjectOpen",
										state: {
											disabled: blocked,
										},
									})}
									data-action={`open project ${candidate.project.projectId}`}
									to="/my/studio/$projectId/items/list"
									params={{
										projectId: candidate.project.projectId,
									}}
									preload={false}
									className="h-full hover:border-accent data-[ui-disabled=true]:cursor-not-allowed data-[ui-disabled=true]:opacity-60"
									onClick={(event) => {
										if (dialogs.readBlockedFn()) event.preventDefault();
									}}
									label={candidate.project.title}
									artwork={<ProjectArtwork candidate={candidate} />}
									details={
										<ArrowRight className="mb-1 size-5 shrink-0 text-accent" />
									}
								/>
								<div className="absolute right-3 top-3 flex gap-1">
									<MyStudioProjectDownload
										candidate={candidate}
										disabled={blocked}
										readBlockedFn={dialogs.readBlockedFn}
									/>
									<LinkButton
										data-action={`delete project ${candidate.project.projectId}`}
										title="Delete project"
										disabled={blocked}
										cursorIntent={
											actions.active === "delete-project"
												? "progress"
												: undefined
										}
										className="grid size-9 place-items-center rounded-lg bg-surface/80 text-muted hover:bg-surface hover:text-accent"
										onClick={() =>
											dialogs.openDeleteFn(candidate, actions.readBlockedFn)
										}
									>
										{dialogs.deleteDialog?.candidate.project.projectId ===
											candidate.project.projectId &&
										dialogs.deleteDialog.pending ? (
											<LoaderCircle className="size-4 animate-spin" />
										) : (
											<Trash2 className="size-4" />
										)}
									</LinkButton>
								</div>
							</div>
						),
					)}
					<MyDiscordCard />
				</div>
			</section>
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
		</MyGameLayout>
	);
};
