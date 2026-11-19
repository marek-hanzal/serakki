import {
	FolderKanban,
	FolderOpen,
	FolderX,
	LoaderCircle,
	PackageOpen,
	Play,
	Trash2,
} from "lucide-react";
import { useMemo, type MouseEvent, type ReactNode } from "react";
import { match } from "ts-pattern";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useGamePreviewController } from "~/game-selector/ui/useGamePreviewController";
import { MediaImage } from "~/resource-delivery/ui/MediaImage";

import { formatVersionFn } from "~/game-version/fn/formatVersionFn";
import type { ProjectCandidateSchema } from "~studio/project-authoring/schema/ProjectCandidateSchema";
import { MenuStyle } from "~studio/ui/constant/MenuStyle";
import { readDataUiFn } from "~studio/ui/fn/readDataUiFn";
import { LinkButton } from "~studio/ui/ui/LinkButton";
import { LinkButtonLink } from "~studio/ui/ui/LinkButtonLink";
import { Status } from "~studio/ui/ui/Status";

const catalogCardClassName = `${MenuStyle.shape} group/game relative isolate flex min-w-0 flex-col overflow-hidden border border-line/60 bg-surface-raised/50 transition-[border-color,background-color] duration-180 hover:border-accent/60 hover:bg-surface-raised`;

const ProjectUpdatedAt = ({ updatedAtMs }: { readonly updatedAtMs: number }) => {
	const { language } = useGameTranslation();
	const formatter = useMemo(
		() =>
			new Intl.DateTimeFormat(language, {
				dateStyle: "medium",
				timeStyle: "short",
			}),
		[
			language,
		],
	);
	const date = new Date(updatedAtMs);
	// Accepted project revisions may outlive Date's range; display limits cannot block the project.
	return Number.isFinite(date.getTime()) ? (
		<time
			className="text-xs text-subtle"
			dateTime={date.toISOString()}
		>
			{formatter.format(date)}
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
	readonly kind: "project";
	readonly navigation?: undefined;
}) => (
	<LinkButtonLink
		data-action={`open project ${id}`}
		to="/desktop/studio/$projectId"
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
const GamePreview = ({
	iconUrl,
	kind,
	opening = false,
	pending = false,
}: {
	readonly kind: "directory" | "project";
	readonly opening?: boolean;
} & useGamePreviewController.Props) => {
	const preview = useGamePreviewController({
		iconUrl,
		pending,
	});
	return (
		<div
			className="group/preview absolute inset-0 grid place-items-center bg-[color-mix(in_srgb,var(--ak-accent)_8%,var(--ak-canvas))] group-data-[ui-locked=true]/game:saturate-35"
			{...readDataUiFn({
				dataUi: "GamePreview",
				state: {
					opening,
				},
			})}
		>
			{match(preview)
				.with(
					{
						status: "pending",
					},
					() =>
						kind === "project" ? (
							<FolderKanban className="size-16 text-subtle/40" />
						) : (
							<PackageOpen className="size-16 text-subtle/40" />
						),
				)
				.with(
					{
						status: "image",
					},
					({ url, key, onFailureFn }) => (
						<MediaImage
							key={key}
							src={url}
							alt=""
							className="size-full object-contain p-4 transition-[transform,opacity] duration-300 ease-out group-hover/game:scale-105 group-data-[ui-opening=true]/preview:opacity-60"
							onFailureFn={onFailureFn}
						/>
					),
				)
				.with(
					{
						status: "fallback",
					},
					() =>
						kind === "directory" ? (
							<Play className="size-14 text-accent" />
						) : (
							<FolderKanban className="size-14 text-accent" />
						),
				)
				.exhaustive()}
			{opening ? (
				<LoaderCircle className="pointer-events-none absolute size-8 animate-spin text-accent" />
			) : null}
		</div>
	);
};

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
	const { translate } = useGameTranslation();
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
						title={translate("Make a new game")}
						description={translate("Start from scratch and make it yours")}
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
									{translate("Open folder")}
								</LinkButton>
							)}
							{onDismissInvalidProjectFn === undefined ? null : (
								<LinkButton
									data-action="remove project from recent"
									disabled={blocked}
									title={translate("Remove from Recent")}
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
							kind="project"
							blocked={blocked}
							readBlockedFn={readBlockedFn}
						>
							<div className="absolute inset-0">
								<GamePreview
									iconUrl={candidate.iconUrl}
									kind="project"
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
									{candidate.ownership === "managed"
										? translate("Managed")
										: translate("Custom")}
								</p>
							</div>
						</CatalogOpenLink>
						{onDeleteProjectFn === undefined ? null : (
							<LinkButton
								data-action={`delete project ${candidate.project.projectId}`}
								disabled={blocked}
								className="absolute bottom-3 right-3 z-2 grid size-8 place-items-center rounded-lg text-muted hover:bg-danger/10 hover:text-danger"
								data-ui="YourProjectsProjectDelete"
								title={translate("Remove project")}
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
