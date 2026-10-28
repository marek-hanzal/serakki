import { match } from "ts-pattern";
import { TemplateAtmosphereSection } from "~/atmosphere-authoring/ui/TemplateAtmosphereSection";
import { useStudioEntry } from "~/studio-entry/ui/useStudioEntry";
import { StudioDraftUnavailableNotice } from "~/authoring-session/ui/StudioDraftUnavailableNotice";
import { TemplateSectionBar } from "~/template-authoring/ui/TemplateSectionBar";
import { StudioFormCard } from "~/studio-control/ui/StudioFormCard";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { StudioFormSectionPage } from "~/studio-control/ui/StudioFormSectionPage";
import { StudioHistoryBackButton } from "~/authoring-shell/ui/StudioHistoryBackButton";
import { StudioTextControl } from "~/studio-control/ui/StudioTextControl";
import { StudioNumberControl } from "~/studio-control/ui/StudioNumberControl";
import { useTemplateFormNavigation } from "~/template-authoring/ui/useTemplateFormNavigation";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { SizeSchema } from "~/item-location/schema/SizeSchema";

interface TemplateFormProps extends useTemplateFormNavigation.Props {}

export const TemplateForm = ({ template, section }: TemplateFormProps) => {
	const studioEntry = useStudioEntry();

	const { onSavedFn, discardFn } = useTemplateFormNavigation({
		template,
		section,
	});
	const controller = useTemplateFormController({
		template,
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
	const fieldErrorFn = (name: string) => issues.find((issue) => issue.path[0] === name)?.message;
	if (controller.missing && !controller.retainDraft) return <p>Template not found.</p>;
	return (
		<StudioFormSectionPage
			confirmation={controller.confirmation}
			secondaryNavigation={
				<TemplateSectionBar
					section={section}
					projectId={project.projectId}
					{...(template === undefined
						? {
								destination: "new" as const,
							}
						: {
								destination: "form" as const,
								templateUid: template.uid,
							})}
				/>
			}
			leading={
				template === undefined ? (
					<StudioHistoryBackButton
						from={studioEntry}
						to="./templates"
						params={{
							projectId: project.projectId,
						}}
					/>
				) : (
					<StudioHistoryBackButton
						from={studioEntry}
						to="./templates/$templateUid/detail/$sectionId"
						params={{
							projectId: project.projectId,
							templateUid: template.uid,
							sectionId: section,
						}}
					/>
				)
			}
			title={<h1 className="text-xl font-semibold">{template?.title ?? "New template"}</h1>}
			discardFn={() => discardFn(controller.missing)}
			saveEnabled={controller.canSave && (dirty || template === undefined)}
			saveFn={saveFn}
			saving={saving}
			error={error}
			notice={
				controller.missing ? (
					<StudioDraftUnavailableNotice dataUi="TemplateDeletedNotice" />
				) : undefined
			}
			rootCard={false}
		>
			<div
				className="grid w-full gap-6"
				data-ui="TemplateForm"
			>
				<div className="grid min-w-0 gap-6">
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
								<TemplateAtmosphereSection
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
								{fieldErrorFn("board") === undefined ? null : (
									<p className="text-danger">{fieldErrorFn("board")}</p>
								)}
								{dimensions === undefined ? null : (
									<BoardGrid
										mode="edit"
										cells={value.board}
										width={dimensions.width}
										height={dimensions.height}
										onCellsChangeFn={(board) => {
											touchFieldFn("board");
											setValueFn({
												...value,
												board: [
													...board,
												],
											});
										}}
									/>
								)}
							</>
						))
						.exhaustive()}
				</div>
			</div>
		</StudioFormSectionPage>
	);
};
