// long-file: 299 lines; one Space detail page: its chrome and the general, board, atmosphere and delete sections share one Space lookup and its commands.
import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioReferenceRow } from "~studio/authoring-shell/ui/StudioReferenceRow";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";
import { SpacePreview } from "~studio/space-authoring/ui/SpacePreview";
import { SpaceAtmosphereSection } from "~studio/atmosphere-authoring/ui/SpaceAtmosphereSection";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { useSpaceCommands } from "~studio/space-authoring/ui/useSpaceCommands";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { match } from "ts-pattern";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";
import { readSpaceDeleteBlockerLocationFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockerLocationFn";
import { SpaceSectionBar } from "~studio/space-authoring/ui/SpaceSectionBar";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { DetailFacts } from "~studio/item-authoring/ui/DetailFacts";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { Copy, Map as MapIcon, Pencil } from "lucide-react";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioItemThumbnail } from "~studio/authoring-form/ui/StudioItemThumbnail";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";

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
	return match(target)
		.with(undefined, () => (
			<StudioReferenceRow
				dataUi="SpaceDeleteBlocker"
				title="Project"
				detail={blocker.message}
			/>
		))
		.with(
			{
				kind: "board",
			},
			(target) => (
				<StudioReferenceRow
					dataUi="SpaceDeleteBlocker"
					title="Project · Board"
					detail={`Space ${target.space}`}
					leading={<MapIcon className="size-5 text-accent" />}
					link={{
						"data-action": "edit starting board",
						from: studioEntry,
						to: "./project/form/$sectionId",
						params: {
							projectId: project.projectId,
							sectionId: "board",
						},
						search: {
							space: target.space,
						},
					}}
				/>
			),
		)
		.with(
			{
				kind: "item",
			},
			({ item, sectionId, sectionLabel, location, search }) => (
				<StudioReferenceRow
					dataUi="SpaceDeleteBlocker"
					title={`${item.title || item.uid} · ${sectionLabel}`}
					detail={location}
					leading={
						<StudioItemThumbnail
							materialUid={item.artwork.materialUid}
							size="sm"
						/>
					}
					link={{
						"data-action": `edit item ${item.uid} ${sectionId}`,
						from: studioEntry,
						to: "./items/$itemUid/form/$sectionId",
						params: {
							projectId: project.projectId,
							itemUid: item.uid,
							sectionId,
						},
						search,
					}}
				/>
			),
		)
		.exhaustive();
};

export const SpaceDetail = ({
	spaceUid,
	section,
}: {
	readonly spaceUid: number;
	readonly section: SpaceSection | "delete";
}) => {
	const studioEntry = useStudioEntry();
	const project = useStudioProject();
	const space = project.config.spaces?.find((entry) => entry.uid === spaceUid);
	const references = readSpaceDeleteBlockersFn(project.config, spaceUid);
	const { pendingUid, error, copyFn, deleteFn } = useSpaceCommands({
		project,
	});
	const pending = pendingUid !== undefined;
	const editActionRef = useStudioEditShortcut();
	const viewport = section === "board" || section === "delete";
	const sectionTitle =
		SpaceSectionOptions.find((candidate) => candidate.value === section)?.label ??
		"Delete space";

	if (space === undefined) return <p className="p-6">Space not found.</p>;
	return (
		<StudioSectionPage
			contentMode={viewport ? "viewport" : "scroll"}
			contentClassName={match(section)
				.with("board", () => "w-full p-6")
				.with("delete", () => "mx-auto w-full p-3")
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
					title={
						<StudioSectionTitle
							section="Space"
							name={space.title}
						/>
					}
					action={
						section === "delete" ? undefined : (
							<div className="flex gap-2">
								<PrimaryButtonLink
									data-action={`edit space ${space.uid}`}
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
				className="mx-auto grid max-w-[90rem] gap-6 data-[ui-board=true]:max-w-none data-[ui-viewport=true]:flex data-[ui-viewport=true]:h-full data-[ui-viewport=true]:min-h-0 data-[ui-viewport=true]:flex-col"
				{...readDataUiFn({
					dataUi: "SpaceDetail",
					state: {
						board: section === "board",
						viewport,
					},
				})}
			>
				{section === "delete" ? null : <FormSectionDivider title={sectionTitle} />}
				{error === undefined ? null : <p className="text-danger">{error}</p>}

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
					.with("delete", () => (
						<StudioDeleteSection
							dataUi="SpaceDeleteSection"
							stateDataUi="SpaceDeleteState"
							blockersDataUi="SpaceDeleteBlockers"
							entity="space"
							blockedCount={references.length}
							description={
								references.length === 0
									? "Deleting this Space removes its saved Board layout."
									: undefined
							}
							confirmation={{
								actionName: `delete space ${spaceUid}`,
								name: space.title,
								pending,
								onConfirmFn: () => void deleteFn(spaceUid),
							}}
						>
							{references.length === 0
								? undefined
								: references.map((reference) => (
										<SpaceDeleteBlockerLink
											blocker={reference}
											key={reference.path.join(".")}
											project={project}
										/>
									))}
						</StudioDeleteSection>
					))
					.exhaustive()}
			</div>
		</StudioSectionPage>
	);
};
