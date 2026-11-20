// long-file: 294 lines; one Space form page: its sections, Board editing and page chrome bind one Space draft controller.
import { StudioSectionTitle } from "~studio/authoring-shell/ui/StudioSectionTitle";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { StudioFormDetailPanel } from "~studio/studio-control/ui/StudioFormDetailPanel";
import { Image, ArrowRight } from "lucide-react";
import { Button } from "~/primitive/ui/Button";
import { paintSpaceMaskFn } from "~studio/space-authoring/fn/paintSpaceMaskFn";
import { readSpaceSaveBoardFn } from "~studio/space-authoring/fn/readSpaceSaveBoardFn";
import { SpacePreview } from "~studio/space-authoring/ui/SpacePreview";
import { readDataUiFn } from "~/primitive/fn/readDataUiFn";
import { match, P } from "ts-pattern";
import { SpaceAtmosphereSection } from "~studio/atmosphere-authoring/ui/SpaceAtmosphereSection";
import { useStudioEntry } from "~studio/studio-entry/ui/useStudioEntry";
import { StudioDraftUnavailableNotice } from "~studio/authoring-session/ui/StudioDraftUnavailableNotice";
import { SpaceSectionBar } from "~studio/space-authoring/ui/SpaceSectionBar";
import { StudioFormCard } from "~studio/studio-control/ui/StudioFormCard";
import { BoardGrid } from "~studio/board-authoring/ui/BoardGrid";
import { StudioFormSectionPage } from "~studio/studio-control/ui/StudioFormSectionPage";
import { StudioHistoryBackButton } from "~studio/authoring-shell/ui/StudioHistoryBackButton";
import { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { StudioNumberControl } from "~studio/studio-control/ui/StudioNumberControl";
import { useSpaceFormNavigation } from "~studio/space-authoring/ui/useSpaceFormNavigation";
import { useSpaceFormController } from "~studio/space-authoring/ui/useSpaceFormController";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceSectionOptions } from "~studio/space-authoring/constant/SpaceSectionOptions";
import { FormSectionDivider } from "~/primitive/ui/FormSectionDivider";

interface SpaceFormProps extends useSpaceFormNavigation.Props {
	readonly newUid?: number;
}

export const SpaceForm = ({ space, section, newUid }: SpaceFormProps) => {
	const studioEntry = useStudioEntry();

	const { onSavedFn, discardFn } = useSpaceFormNavigation({
		space,
		section,
	});
	const controller = useSpaceFormController({
		newUid,
		space,
		onSavedFn,
	});
	const {
		project,
		value,
		dimensions,
		setValueFn,
		touchFieldFn,
		dirty,
		saving,
		saveFn,
		error,
		issues,
	} = controller;
	const saveBoard = readSpaceSaveBoardFn(value);
	const fieldErrorFn = (name: string) => issues.find((issue) => issue.path[0] === name)?.message;
	const sectionTitle =
		SpaceSectionOptions.find((candidate) => candidate.value === section)?.label ?? section;
	const content = (
		<div
			className="grid w-full min-h-0 gap-6 data-[ui-board=true]:h-full data-[ui-board=true]:py-6 data-[ui-board=true]:grid-rows-[auto_minmax(0,1fr)]"
			{...readDataUiFn({
				dataUi: "SpaceForm",
				state: {
					board: section === "board",
				},
			})}
		>
			<FormSectionDivider title={sectionTitle} />
			<div className="flex min-w-0 min-h-0 flex-col gap-6">
				{match(section)
					.with("general", () => (
						<StudioFormCard>
							<StudioTextControl
								name="title"
								label="Title"
								value={value.title}
								error={fieldErrorFn("title")}
								onChangeFn={(title) => {
									touchFieldFn("title");
									setValueFn({
										...value,
										title,
									});
								}}
							/>
							<div className="grid grid-cols-2 gap-4">
								<StudioNumberControl
									label="Width"
									value={value.width}
									min={1}
									max={SizeSchema.shape.width.maxValue ?? undefined}
									error={fieldErrorFn("width")}
									onChangeFn={(width) => {
										touchFieldFn("width");
										setValueFn({
											...value,
											width,
										});
									}}
								/>
								<StudioNumberControl
									label="Height"
									value={value.height}
									min={1}
									max={SizeSchema.shape.height.maxValue ?? undefined}
									error={fieldErrorFn("height")}
									onChangeFn={(height) => {
										touchFieldFn("height");
										setValueFn({
											...value,
											height,
										});
									}}
								/>
							</div>
						</StudioFormCard>
					))
					.with("atmosphere", () => (
						<StudioFormCard>
							<SpaceAtmosphereSection
								atmosphereUid={value.atmosphereUid}
								error={fieldErrorFn("atmosphereUid")}
								onChangeFn={(atmosphereUid) => {
									touchFieldFn("atmosphereUid");
									setValueFn({
										...value,
										atmosphereUid,
									});
								}}
							/>
						</StudioFormCard>
					))
					.with("board", () => (
						<>
							{fieldErrorFn("mask") === undefined ? null : (
								<p className="text-danger">{fieldErrorFn("mask")}</p>
							)}
							{fieldErrorFn("board") === undefined ? null : (
								<p className="text-danger">{fieldErrorFn("board")}</p>
							)}
							{dimensions === undefined ? null : (
								<BoardGrid
									fit
									mode="edit"
									cells={value.board}
									mask={value.mask}
									sourceRevision={project.revision}
									invalidCells={issues.flatMap((issue) =>
										match(issue.path)
											.with(
												[
													"board",
													P.select(P.number),
													...P.array(P._),
												],
												(index) => {
													const cell = saveBoard[index];
													return cell === undefined
														? []
														: [
																cell,
															];
												},
											)
											.otherwise(() => []),
									)}
									onMaskPaintFn={(positions, enabled) => {
										touchFieldFn("mask");
										touchFieldFn("board");
										setValueFn((current) => ({
											...current,
											mask: paintSpaceMaskFn({
												mask: current.mask,
												positions,
												enabled,
											}),
										}));
									}}
									width={dimensions.width}
									height={dimensions.height}
									onCellsChangeFn={(change) => {
										touchFieldFn("board");
										setValueFn((current) => ({
											...current,
											board: [
												...(typeof change === "function"
													? change(current.board)
													: change),
											],
										}));
									}}
								/>
							)}
						</>
					))
					.exhaustive()}
			</div>
		</div>
	);
	if (controller.missing && !controller.retainDraft) return <p>Space not found.</p>;
	return (
		<StudioFormSectionPage
			contentMode="viewport"
			layout="workspace"
			confirmation={controller.confirmation}
			secondaryNavigation={
				<SpaceSectionBar
					projectId={project.projectId}
					{...(space === undefined
						? {
								destination: "new" as const,
							}
						: {
								destination: "form" as const,
								spaceUid: space.uid,
							})}
				/>
			}
			leading={
				space === undefined ? (
					<StudioHistoryBackButton
						from={studioEntry}
						to="./spaces"
						params={{
							projectId: project.projectId,
						}}
					/>
				) : (
					<StudioHistoryBackButton
						from={studioEntry}
						to="./spaces/$spaceUid/detail/$sectionId"
						params={{
							projectId: project.projectId,
							spaceUid: space.uid,
							sectionId: section,
						}}
					/>
				)
			}
			title={
				<StudioSectionTitle
					section="Space"
					name={space?.title ?? "New"}
				/>
			}
			discardFn={() => discardFn(controller.missing)}
			saveEnabled={controller.canSave && (dirty || space === undefined)}
			saveFn={saveFn}
			saving={saving}
			error={error}
			notice={
				controller.missing ? (
					<StudioDraftUnavailableNotice dataUi="SpaceDeletedNotice" />
				) : undefined
			}
			rootCard={false}
		>
			{section === "board" ? (
				content
			) : (
				<StudioFormPanels
					key={section}
					title={sectionTitle}
					rootList={false}
				>
					{content}
					{section === "general" ? (
						<StudioFormDetailPanel
							title="Space preview"
							fill
							icon={Image}
							selectionKey="space-preview"
							triggerFn={(openFn) => (
								<Button
									data-action="open space preview"
									onClick={openFn}
									className="w-full justify-start gap-3"
								>
									<Image className="size-4 text-accent" />
									View space
									<ArrowRight className="ml-auto size-4 text-accent" />
								</Button>
							)}
						>
							{() => <SpacePreview space={value} />}
						</StudioFormDetailPanel>
					) : null}
				</StudioFormPanels>
			)}
		</StudioFormSectionPage>
	);
};
