import { StudioDeleteSection } from "~studio/authoring-shell/ui/StudioDeleteSection";
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import type { SpaceSection } from "~studio/space-authoring/type/SpaceSection";
import { SpacePreview } from "~studio/space-authoring/ui/SpacePreview";
import { SpaceAtmosphereSection } from "~studio/atmosphere-authoring/ui/SpaceAtmosphereSection";
import { useSpaceCommands } from "~studio/space-authoring/ui/useSpaceCommands";
import { match } from "ts-pattern";
import { readSpaceDeleteBlockersFn } from "~studio/space-authoring/fn/readSpaceDeleteBlockersFn";
import { DiagnosticLocationRow } from "~studio/game-config-diagnostic/ui/DiagnosticLocationRow";
import { SpaceSectionBar } from "~studio/space-authoring/ui/SpaceSectionBar";
import { DetailFact } from "~studio/item-authoring/ui/DetailFact";
import { FactList } from "~studio/studio-control/ui/FactList";
import { Fact } from "~studio/studio-control/ui/Fact";
import { FormSectionDivider } from "~studio/studio-control/ui/FormSectionDivider";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { StudioRootCard } from "~studio/authoring-shell/ui/StudioRootCard";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { useStudioEditShortcut } from "~studio/authoring-shell/ui/useStudioEditShortcut";
import { Copy, Pencil } from "lucide-react";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { useStudioProject } from "~studio/authoring-session/ui/useStudioProject";
import { StudioSectionPage } from "~studio/authoring-shell/ui/StudioSectionPage";
import { StudioSectionNavigation } from "~studio/authoring-shell/ui/StudioSectionNavigation";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { PrimaryButtonLink } from "~/primitive/ui/PrimaryButtonLink";
import { LinkButton } from "~/primitive/ui/LinkButton";

export const SpaceDetail = ({
	spaceUid,
	section,
}: {
	readonly spaceUid: number;
	readonly section: SpaceSection | "delete";
}) => {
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
							to="/studio/$projectId/spaces"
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
									ref={editActionRef}
									className="h-10 min-h-10 gap-2 px-3 py-2 text-sm"
									to="/studio/$projectId/spaces/$spaceUid/form/$sectionId"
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
								<FactList columns={2}>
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
								</FactList>
								{space.description === undefined ? null : (
									<FactList columns={1}>
										<Fact
											label="Description"
											value={space.description}
										/>
									</FactList>
								)}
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
										<DiagnosticLocationRow
											dataUi="SpaceDeleteBlocker"
											diagnostic={reference}
											key={reference.path.join(".")}
										/>
									))}
						</StudioDeleteSection>
					))
					.exhaustive()}
			</div>
		</StudioSectionPage>
	);
};
