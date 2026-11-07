import { StudioSectionTitle } from "~/authoring-shell/ui/StudioSectionTitle";
import { useCallback, useState } from "react";
import { LinkButton } from "~/ui/ui/LinkButton";
import { LinkButtonLink } from "~/ui/ui/LinkButtonLink";
import { ConditionControl } from "~/condition/ui/ConditionControl";
import type { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { StudioFormDetailPanel } from "~/studio-control/ui/StudioFormDetailPanel";
import { Image, ArrowRight, LocateFixed, MapPin } from "lucide-react";
import { Button } from "~/ui/ui/Button";
import { isConditionReferencedFn } from "~/condition/fn/isConditionReferencedFn";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { SpaceExecutionFields } from "~/space-authoring/ui/SpaceExecutionFields";
import { StudioChoiceControl } from "~/studio-control/ui/StudioChoiceControl";
import { paintSpaceMaskFn } from "~/space-authoring/fn/paintSpaceMaskFn";
import { readSpaceSaveBoardFn } from "~/space-authoring/fn/readSpaceSaveBoardFn";
import { SpacePreview } from "~/space-authoring/ui/SpacePreview";
import { readDataUiFn } from "~/ui/fn/readDataUiFn";
import { match, P } from "ts-pattern";
import { SpaceAtmosphereSection } from "~/atmosphere-authoring/ui/SpaceAtmosphereSection";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { SpaceSectionBar } from "~/space-authoring/ui/SpaceSectionBar";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useSpaceFormNavigation } from "~/space-authoring/ui/useSpaceFormNavigation";
import { useSpaceFormController } from "~/space-authoring/ui/useSpaceFormController";
import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { SpaceSectionOptions } from "~/space-authoring/constant/SpaceSectionOptions";
import { StudioFormSectionDivider } from "~/studio-control/ui/StudioFormSectionDivider";

interface SpaceFormProps extends useSpaceFormNavigation.Props {}

export const SpaceForm = ({ space, section, selection = {} }: SpaceFormProps) => {
	const studioEntry = useStudioEntry();

	const { onSavedFn, discardFn } = useSpaceFormNavigation({
		space,
		section,
		selection,
	});
	const controller = useSpaceFormController({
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
	const onConditionChangeFn = useCallback(
		(condition: ConditionSchema.Type) => {
			touchFieldFn("conditions");
			setValueFn((current) => ({
				...current,
				conditions: current.conditions.some(({ uid }) => uid === condition.uid)
					? current.conditions.map((entry) =>
							entry.uid === condition.uid ? condition : entry,
						)
					: [
							...current.conditions,
							condition,
						],
			}));
		},
		[
			setValueFn,
			touchFieldFn,
		],
	);
	const onConditionClearFn = useCallback(
		(uid: string) => {
			if (space?.conditions.some((entry) => entry.uid === uid)) return;
			setValueFn((current) =>
				isConditionReferencedFn(current, uid)
					? current
					: {
							...current,
							conditions: current.conditions.filter((entry) => entry.uid !== uid),
						},
			);
		},
		[
			setValueFn,
			space,
		],
	);
	const [conditionRepair, setConditionRepairFn] = useState<{
		readonly uid: string;
		readonly attempt: number;
	}>();
	const openConditionRepairFn = (uid: string) =>
		setConditionRepairFn((current) => ({
			uid,
			attempt: (current?.attempt ?? 0) + 1,
		}));
	const conditionIssue = issues.find(
		({ path }) => path[0] === "conditions" && typeof path[1] === "number",
	);
	const invalidCondition =
		typeof conditionIssue?.path[1] === "number"
			? value.conditions[conditionIssue.path[1]]
			: undefined;
	const rootList = section === "reactions";
	const content = (
		<div
			className="grid w-full min-h-0 gap-6 data-[ui-list=true]:flex data-[ui-list=true]:flex-1 data-[ui-list=true]:flex-col data-[ui-board=true]:h-full data-[ui-board=true]:py-6 data-[ui-board=true]:grid-rows-[auto_minmax(0,1fr)]"
			{...readDataUiFn({
				dataUi: "SpaceForm",
				state: {
					board: section === "board",
					list: rootList,
				},
			})}
		>
			{rootList ? null : (
				<StudioFormSectionDivider
					title={sectionTitle}
					afterTitle={
						section === "board" && invalidCondition !== undefined
							? match(space)
									.with(P.nullish, () => (
										<LinkButtonLink
											data-action="fix condition"
											from={studioEntry}
											to="./spaces/new/$sectionId"
											params={{
												projectId: project.projectId,
												sectionId: "general",
											}}
											onClick={() =>
												openConditionRepairFn(invalidCondition.uid)
											}
										>
											Fix condition:{" "}
											{invalidCondition.title || "Unnamed Condition"}
										</LinkButtonLink>
									))
									.otherwise((space) => (
										<LinkButtonLink
											data-action="fix condition"
											from={studioEntry}
											to="./spaces/$spaceUid/form/$sectionId"
											params={{
												projectId: project.projectId,
												spaceUid: space.uid,
												sectionId: "general",
											}}
											onClick={() =>
												openConditionRepairFn(invalidCondition.uid)
											}
										>
											Fix condition:{" "}
											{invalidCondition.title || "Unnamed Condition"}
										</LinkButtonLink>
									))
							: undefined
					}
				/>
			)}
			{section === "board" || invalidCondition === undefined ? null : (
				<LinkButton
					data-action="fix condition"
					className="justify-self-start"
					onClick={() => openConditionRepairFn(invalidCondition.uid)}
				>
					Fix condition: {invalidCondition.title || "Unnamed Condition"}
				</LinkButton>
			)}
			{section === "board" || conditionRepair === undefined ? null : (
				<ConditionControl
					key={conditionRepair.attempt}
					label="Condition"
					value={conditionRepair.uid}
					onChangeFn={(uid) =>
						setConditionRepairFn((current) =>
							current === undefined
								? current
								: {
										...current,
										uid,
									},
						)
					}
					initialOpen
					triggerHidden
				/>
			)}
			<div
				className="flex min-w-0 min-h-0 flex-col gap-6 data-[ui-list=true]:flex-1"
				data-ui-list={rootList}
			>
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
							<StudioChoiceControl
								label="Execution origin"
								value={value.origin === undefined ? "center" : "explicit"}
								options={[
									{
										value: "center",
										label: "Geometric center",
										icon: LocateFixed,
										description:
											"Use the Space's geometric center as the action origin.",
									},
									{
										value: "explicit",
										label: "Exact cell",
										icon: MapPin,
										description:
											"Use the coordinates you choose as the action origin.",
									},
								]}
								error={fieldErrorFn("origin")}
								description="The origin is a spatial reference, not an occupant. Active consumers require an enabled cell."
								onChangeFn={(mode) => {
									touchFieldFn("origin");
									setValueFn({
										...value,
										origin:
											mode === "center"
												? undefined
												: {
														x: Math.floor(value.width / 2),
														y: Math.floor(value.height / 2),
													},
									});
								}}
							/>
							{value.origin === undefined ? null : (
								<div className="grid grid-cols-2 gap-4">
									{(
										[
											"x",
											"y",
										] as const
									).map((axis) => (
										<StudioNumberControl
											key={axis}
											label={`Origin ${axis.toUpperCase()}`}
											min={0}
											step={1}
											value={value.origin?.[axis] ?? 0}
											onChangeFn={(coordinate) => {
												touchFieldFn("origin");
												setValueFn({
													...value,
													origin: {
														x: value.origin?.x ?? 0,
														y: value.origin?.y ?? 0,
														[axis]: coordinate,
													},
												});
											}}
										/>
									))}
								</div>
							)}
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
					.with("conditions", "reactions", "interval", "lifetime", (section) => (
						<SpaceExecutionFields
							key={`${section}:${selection.conditionUid ?? ""}`}
							section={section}
							value={value}
							onChangeFn={(next) => {
								touchFieldFn(section);
								setValueFn((current) => ({
									...current,
									[section]: next[section],
								}));
							}}
						/>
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
					section={section}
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
						search={{
							conditionUid: selection.conditionUid,
							ruleSetUid: selection.ruleSetUid,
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
			<LineAuthoringContext
				value={{
					definitions: value,
					onConditionChangeFn,
					onConditionClearFn,
					values: value,
					validationIssues: issues,
					submissionAttempts: 0,
					selection,
				}}
			>
				{section === "board" ? (
					content
				) : (
					<StudioFormPanels
						key={section}
						title={sectionTitle}
						rootList={rootList}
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
			</LineAuthoringContext>
		</StudioFormSectionPage>
	);
};
