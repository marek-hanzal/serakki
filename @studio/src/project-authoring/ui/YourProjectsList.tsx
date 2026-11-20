import { FolderKanban, FolderOpen, FolderX, Trash2 } from "lucide-react";
import type { MouseEvent, ReactNode } from "react";
import { GamePreview } from "~/game-selector/ui/GamePreview";
import { catalogCardClassName } from "~/game-selector/constant/catalogCardClassName";

import { formatVersionFn } from "~studio/game-version/fn/formatVersionFn";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { LinkButton } from "~/primitive/ui/LinkButton";
import { LinkButtonLink } from "~/primitive/ui/LinkButtonLink";
import { Status } from "~/primitive/ui/Status";

const projectUpdatedAtFormatter = new Intl.DateTimeFormat("en", {
	dateStyle: "medium",
	timeStyle: "short",
});

const ProjectUpdatedAt = ({ updatedAtMs }: { readonly updatedAtMs: number }) => {
	const date = new Date(updatedAtMs);
	// Accepted project revisions may outlive Date's range; display limits cannot block the project.
	return Number.isFinite(date.getTime()) ? (
		<time
			className="text-xs text-subtle"
			dateTime={date.toISOString()}
		>
			{projectUpdatedAtFormatter.format(date)}
		</time>
	) : (
		<span className="text-xs text-subtle">—</span>
	);
};

interface YourProjectsListProps {
	readonly openingProjectId?: string;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
	readonly onDeleteProjectFn?: (
		candidate: Extract<
			ProjectCandidateSchema.Type,
			{
				type: "valid";
			}
		>,
	) => void;
	readonly onDismissInvalidProjectFn?: (root: string) => void;
	readonly onOpenProjectFolderFn?: (root: string) => void;
}
const CatalogOpenLink = ({
	children,
	blocked,
	readBlockedFn,
	id,
}: {
	readonly children: ReactNode;
	readonly blocked: boolean;
	readonly readBlockedFn?: () => boolean;
	readonly id: string;
}) => (
	<LinkButtonLink
		data-action={`open project ${id}`}
		to="/studio/$projectId"
		params={{
			projectId: id,
		}}
		preload={false}
		disabled={blocked}
		onClick={(event: MouseEvent<HTMLAnchorElement>) => {
			if (blocked || readBlockedFn?.()) event.preventDefault();
		}}
		className="absolute inset-0 flex flex-col rounded-[inherit] text-foreground hover:text-foreground hover:no-underline"
		data-ui="YourProjectsCardOpen"
	>
		{children}
	</LinkButtonLink>
);
/** Authored projects retain their existing card and file-operation presentation. */
export const YourProjectsList = ({
	openingProjectId,
	blocked,
	readBlockedFn,
	projects,
	onDeleteProjectFn,
	onDismissInvalidProjectFn,
	onOpenProjectFolderFn,
}: YourProjectsListProps) => {
	return (
		<div
			className="grid min-h-full grid-cols-3 content-start gap-4"
			data-ui="YourProjectsList"
		>
			{projects.length === 0 ? (
				<div className="col-span-full">
					<Status
						icon={FolderKanban}
						size="large"
						variant="flat"
						title="Make a new game"
						description="Start from scratch and make it yours"
					/>
				</div>
			) : null}
			{projects.map((candidate) =>
				candidate.type === "invalid" ? (
					<article
						key={candidate.root}
						className={`${catalogCardClassName} min-h-72 p-4`}
						data-ui="YourProjectsInvalidProjectRow"
					>
						<div className="grid h-32 place-items-center">
							<FolderX className="size-14 text-danger" />
						</div>
						<h2 className="truncate text-lg font-semibold">{candidate.title}</h2>
						<p className="mt-2 break-words text-xs text-danger">
							{candidate.validationError}
						</p>
						<p
							className="mt-2 truncate text-xs text-subtle"
							title={candidate.root}
						>
							{candidate.root}
						</p>
						<div className="mt-auto flex justify-between gap-3 pl-4 pt-4">
							{onOpenProjectFolderFn === undefined ? null : (
								<LinkButton
									data-action="open project folder"
									disabled={blocked}
									className="inline-flex items-center gap-1.5 text-xs"
									onClick={() => onOpenProjectFolderFn(candidate.root)}
								>
									<FolderOpen className="size-4" />
									Open folder
								</LinkButton>
							)}
							{onDismissInvalidProjectFn === undefined ? null : (
								<LinkButton
									data-action="remove project from recent"
									disabled={blocked}
									title="Remove from Recent"
									onClick={() => onDismissInvalidProjectFn(candidate.root)}
								>
									<Trash2 className="size-4" />
								</LinkButton>
							)}
						</div>
					</article>
				) : (
					<article
						key={candidate.project.projectId}
						className={`${catalogCardClassName} h-72`}
						data-ui="YourProjectsRow"
						data-row-kind="project"
					>
						<CatalogOpenLink
							id={candidate.project.projectId}
							blocked={blocked}
							readBlockedFn={readBlockedFn}
						>
							<div className="absolute inset-0">
								<GamePreview
									pendingIcon={FolderKanban}
									fallbackIcon={FolderKanban}
									iconUrl={candidate.iconUrl}
									opening={openingProjectId === candidate.project.projectId}
								/>
							</div>
							<div className="relative z-1 mt-auto grid shrink-0 gap-1 rounded-b-[inherit] bg-canvas/55 px-4 py-3 text-shadow-caption backdrop-blur-sm">
								<div className="flex items-baseline gap-3">
									<h2
										className="min-w-0 flex-1 truncate text-base font-semibold"
										title={candidate.project.title}
									>
										{candidate.project.title}
									</h2>
									<span className="shrink-0 text-xs text-subtle">
										v{formatVersionFn(candidate.project.version)}
									</span>
								</div>
								<ProjectUpdatedAt updatedAtMs={candidate.project.updatedAtMs} />
								<p className="pl-4 pr-8 text-xs text-muted">
									{candidate.ownership === "managed" ? "Managed" : "Custom"}
								</p>
							</div>
						</CatalogOpenLink>
						{onDeleteProjectFn === undefined ? null : (
							<LinkButton
								data-action={`delete project ${candidate.project.projectId}`}
								disabled={blocked}
								className="absolute bottom-3 right-3 z-2 grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
								data-ui="YourProjectsProjectDelete"
								title="Remove project"
								onClick={() => onDeleteProjectFn(candidate)}
							>
								<Trash2 className="size-4" />
							</LinkButton>
						)}
					</article>
				),
			)}
		</div>
	);
};
