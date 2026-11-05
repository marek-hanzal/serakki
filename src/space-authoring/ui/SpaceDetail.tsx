import { useSearch } from "@tanstack/react-router";
import type { SpaceSection } from "~/space-authoring/type/SpaceSection";
import { SpaceExecutionDetail } from "~/space-authoring/ui/SpaceExecutionDetail";
import { SpacePreview } from "~/space-authoring/ui/SpacePreview";
import { SpaceAtmosphereSection } from "~/atmosphere-authoring/ui/SpaceAtmosphereSection";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { useSpaceCommands } from "~/space-authoring/ui/useSpaceCommands";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { match } from "ts-pattern";
import { readSpaceDeleteBlockersFn } from "~/space-authoring/fn/readSpaceDeleteBlockersFn";
import { readSpaceDeleteBlockerLocationFn } from "~/space-authoring/fn/readSpaceDeleteBlockerLocationFn";
import { Status } from "~/ui/ui/Status";
import { SpaceSectionBar } from "~/space-authoring/ui/SpaceSectionBar";
import { DetailFact } from "~/item-authoring/ui/DetailFact";
import { DetailFacts } from "~/item-authoring/ui/DetailFacts";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";
import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { StudioRootCard } from "~/authoring-shell/ui/StudioRootCard";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { useStudioEditShortcut } from "~/authoring-shell/ui/useStudioEditShortcut";
import { ChevronRight, Copy, Map as MapIcon, Pencil, ShieldCheck, ShieldAlert } from "lucide-react";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { useStudioProject } from "~/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~/authoring-form/ui/StudioItemThumbnail";
import { StudioSectionPage } from "~/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~/authoring-shell/ui/StudioSectionNavigation";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { ButtonLink } from "~/ui/ui/ButtonLink";
import { DangerButton } from "~/ui/ui/DangerButton";
import { PrimaryButtonLink } from "~/ui/ui/PrimaryButtonLink";
import { LinkButton } from "~/ui/ui/LinkButton";

import type { GameDiagnosticSchema } from "~/game-config-diagnostic/schema/GameDiagnosticSchema";

const SpaceDeleteBlockerLink = ({
	blocker,
	project,
}: {
	readonly blocker: GameDiagnosticSchema.Type;
	readonly project: ProjectPayloadSchema.Type;
}) => {
	const studioEntry = useStudioEntry();

	const target = readSpaceDeleteBlockerLocationFn({
		config: project.config,
		path: blocker.path,
	});
	if (target === undefined) return null;
	const className =
		"ak-list-row ak-list-row-interactive flex min-h-0 min-w-0 items-center justify-start gap-4 p-4 text-left";
	return match(target)
		.with(
			{
				kind: "board",
			},
			(target) => (
				<ButtonLink
					data-action="edit starting board"
					from={studioEntry}
					to="./project/form/$sectionId"
					params={{
						projectId: project.projectId,
						sectionId: "board",
					}}
					search={{
						space: target.space,
					}}
					className={className}
					data-ui="SpaceDeleteBlocker"
				>
					<span className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-surface-raised text-accent">
						<MapIcon className="size-5" />
					</span>
					<span className="min-w-0 flex-1">
						<span className="block truncate text-sm font-semibold">
							Project · Board
						</span>
						<span className="mt-1 block text-xs leading-5 text-muted">
							Space {target.space}
						</span>
					</span>
					<ChevronRight className="size-5 shrink-0 text-subtle" />
				</ButtonLink>
			),
		)
		.with(
			{
				kind: "space",
			},
			(target) => (
				<ButtonLink
					data-action={`edit space ${target.space.uid} ${target.sectionId}`}
					from={studioEntry}
					to="./spaces/$spaceUid/form/$sectionId"
					params={{
						projectId: project.projectId,
						spaceUid: target.space.uid,
						sectionId: target.sectionId,
					}}
					search={{
						lineUid: target.lineUid,
						reactionUid: target.reactionUid,
					}}
					className={className}
					data-ui="SpaceDeleteBlocker"
				>
					<MapIcon className="size-5 text-accent" />
					<span className="min-w-0 flex-1">
						<span className="block font-semibold">
							{target.space.title} ·{" "}
							{SpaceSectionOptions.find(({ value }) => value === target.sectionId)
								?.label ?? "Space"}
						</span>
						<span className="block text-xs text-muted">{target.location}</span>
					</span>
					<ChevronRight className="size-5 text-subtle" />
				</ButtonLink>
			),
		)
		.with(
			{
				kind: "item",
			},
			(target) => {
				const { item, sectionId, sectionLabel } = target;
				return (
					<ButtonLink
						data-action={`edit item ${item.uid} ${sectionId}`}
						from={studioEntry}
						to="./items/$itemUid/form/$sectionId"
						params={{
							projectId: project.projectId,
							itemUid: item.uid,
							sectionId,
						}}
						search={target.search}
						className={className}
						data-ui="SpaceDeleteBlocker"
					>
						<StudioItemThumbnail
							materialUid={item.artwork.materialUid}
							size="sm"
						/>
						<span className="min-w-0 flex-1">
							<span className="block truncate text-sm font-semibold">
								{item.title || item.uid} · {sectionLabel}
							</span>
							<span className="mt-1 block text-xs leading-5 text-muted">
								{target.location}
							</span>
						</span>
						<ChevronRight className="size-5 shrink-0 text-subtle" />
					</ButtonLink>
				);
			},
		)
		.exhaustive();
};

export const SpaceDetail = ({
	spaceUid,
	section,
}: {
	readonly spaceUid: string;
	readonly section: SpaceSection | "delete";
}) => {
	const studioEntry = useStudioEntry();
	const search = useSearch({
		strict: false,
	});

	const project = useStudioProject();
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	const references = readSpaceDeleteBlockersFn(project.config, spaceUid);
	const { pendingUid, error, copyFn, deleteFn } = useSpaceCommands({
		project,
	});
	const pending = pendingUid !== undefined;
	const editActionRef = useStudioEditShortcut();
	const sectionTitle =
		SpaceSectionOptions.find((candidate) => candidate.value === section)?.label ??
		"Delete space";

	if (space === undefined) return <p className="p-6">Space not found.</p>;
	return (
		<StudioSectionPage
			contentMode={section === "board" ? "viewport" : "scroll"}
			contentClassName={match(section)
				.with("board", () => "w-full p-6")
				.with("delete", () => "mx-auto w-full")
				.otherwise(() => "mx-auto w-3/4")}
			secondaryNavigation={
				<SpaceSectionBar
					actions={
						section === "delete" ? undefined : (
							<LinkButton
								data-action={`duplicate space ${spaceUid}`}
								className="inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap"
								cursorIntent={pending ? "progress" : undefined}
								data-ui="SpaceDuplicate"
								disabled={pending}
								onClick={() => void copyFn(spaceUid)}
							>
								<Copy className="size-4" />
								Copy
							</LinkButton>
						)
					}
					section={section}
					projectId={project.projectId}
					spaceUid={spaceUid}
					destination="detail"
				/>
			}
			header={
				<StudioSectionNavigation
					leading={
						<StudioHistoryBackButton
							from={studioEntry}
							to="./spaces"
							params={{
								projectId: project.projectId,
							}}
						/>
					}
					title={<h1 className="text-xl font-semibold">{space.title}</h1>}
					action={
						section === "delete" ? undefined : (
							<div className="flex gap-2">
								<PrimaryButtonLink
									data-action={`edit space ${space.uid}`}
									search={{
										conditionUid: search.conditionUid,
										ruleSetUid: search.ruleSetUid,
									}}
									from={studioEntry}
									ref={editActionRef}
									className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
									to="./spaces/$spaceUid/form/$sectionId"
									params={{
										projectId: project.projectId,
										spaceUid: space.uid,
										sectionId: section,
									}}
								>
									<Pencil className="mr-2 size-4" />
									Edit
								</PrimaryButtonLink>
							</div>
						)
					}
				/>
			}
		>
			<div
				className="mx-auto grid max-w-[90rem] gap-6 data-[ui-board=true]:max-w-none data-[ui-board=true]:flex data-[ui-board=true]:h-full data-[ui-board=true]:min-h-0 data-[ui-board=true]:flex-col"
				{...readDataUiFn({
					dataUi: "SpaceDetail",
					state: {
						board: section === "board",
					},
				})}
			>
				<StudioFormSectionDivider title={sectionTitle} />
				{error === undefined ? null : <p className="text-danger">{error}</p>}
				{section === "delete" ? (
					<section
						className="grid gap-3"
						data-ui="SpaceDeleteSection"
					>
						<Status
							dataUi="SpaceDeleteState"
							size="large"
							variant="flat"
							icon={references.length > 0 ? ShieldAlert : ShieldCheck}
							title={
								references.length > 0
									? "This space cannot be deleted yet"
									: "This space can be deleted"
							}
							description={
								references.length > 0
									? `${references.length} ${references.length === 1 ? "use must be removed first." : "uses must be removed first."}`
									: "Deleting this space removes its saved board layout from the project."
							}
							action={
								references.length > 0 ? undefined : (
									<DangerButton
										data-action={`delete space ${spaceUid}`}
										disabled={pending}
										onClick={() => void deleteFn(spaceUid)}
									>
										Delete
									</DangerButton>
								)
							}
						/>
						{references.length > 0 ? (
							<div
								className="ak-list grid gap-2"
								data-ui="SpaceDeleteBlockers"
							>
								{references.map((reference) => (
									<SpaceDeleteBlockerLink
										blocker={reference}
										key={reference.path.join(".")}
										project={project}
									/>
								))}
							</div>
						) : null}
					</section>
				) : null}
				{match(section)
					.with("general", () => (
						<>
							<StudioRootCard dataUi="SpaceGeneralDetail">
								<DetailFacts columns={2}>
									<DetailFact
										label="Title"
										value={space.title}
									/>
									<DetailFact
										label="UID"
										value={<code>{space.uid}</code>}
									/>
									<DetailFact
										label="Capacity"
										value={`${space.width} × ${space.height}; ${space.width * space.height - space.mask.length} usable cells`}
									/>
									<DetailFact
										label="Items"
										value={space.board.length}
									/>
								</DetailFacts>
							</StudioRootCard>
							<SpacePreview space={space} />
						</>
					))
					.with("board", () => (
						<StudioRootCard
							className="min-h-0 flex-1"
							dataUi="SpaceBoardDetail"
						>
							<BoardGrid
								fit
								mode="detail"
								cells={space.board}
								width={space.width}
								height={space.height}
								mask={space.mask}
								items={project.config.itemById}
								projectId={project.projectId}
							/>
						</StudioRootCard>
					))
					.with("atmosphere", () => (
						<StudioRootCard dataUi="SpaceAtmosphereDetail">
							<SpaceAtmosphereSection atmosphereUid={space.atmosphereUid} />
						</StudioRootCard>
					))
					.with("conditions", "reactions", "interval", "lifetime", (section) => (
						<SpaceExecutionDetail
							conditionUid={search.conditionUid}
							space={space}
							section={section}
						/>
					))
					.with("delete", () => null)
					.exhaustive()}
			</div>
		</StudioSectionPage>
	);
};
