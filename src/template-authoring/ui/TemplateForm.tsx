import { useStudioEntry } from "~/editor-entry/ui/useStudioEntry";
import { EditorDraftUnavailableNotice } from "~/authoring-session/ui/EditorDraftUnavailableNotice";
import { TemplateSectionBar } from "~/template-authoring/ui/TemplateSectionBar";
import { EditorFormCard } from "~/editor-control/ui/EditorFormCard";
import { BoardGrid } from "~/board-authoring/ui/BoardGrid";
import { EditorFormSectionPage } from "~/editor-control/ui/EditorFormSectionPage";
import { EditorHistoryBackButton } from "~/authoring-shell/ui/EditorHistoryBackButton";
import { EditorTextControl } from "~/editor-control/ui/EditorTextControl";
import { EditorNumberControl } from "~/editor-control/ui/EditorNumberControl";
import { useTranslator } from "~/translation/ui/useTranslator";
import { useTemplateFormNavigation } from "~/template-authoring/ui/useTemplateFormNavigation";
import { useTemplateFormController } from "~/template-authoring/ui/useTemplateFormController";
import { useTemplateFormFocus } from "~/template-authoring/ui/useTemplateFormFocus";

interface TemplateFormProps extends useTemplateFormNavigation.Props {}

export const TemplateForm = ({ template, section }: TemplateFormProps) => {
	const studioEntry = useStudioEntry();

	const translator = useTranslator();
	const rootRef = useTemplateFormFocus({
		section,
	});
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
	if (controller.missing && !controller.retainDraft)
		return <p>{translator.textFn("Template not found.")}</p>;
	return (
		<EditorFormSectionPage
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
					<EditorHistoryBackButton
						from={studioEntry}
						to="./templates"
						params={{
							projectId: project.projectId,
						}}
					/>
				) : (
					<EditorHistoryBackButton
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
			title={
				<h1 className="text-xl font-semibold">
					{template?.title ?? translator.textFn("New template")}
				</h1>
			}
			discardFn={() => discardFn(controller.missing)}
			saveEnabled={controller.canSave && (dirty || template === undefined)}
			saveFn={saveFn}
			saving={saving}
			error={error}
			notice={
				controller.missing ? (
					<EditorDraftUnavailableNotice dataUi="TemplateDeletedNotice" />
				) : undefined
			}
			rootCard={false}
		>
			<div
				className="grid w-full gap-6"
				data-ui="TemplateForm"
				ref={rootRef}
			>
				<div className="grid min-w-0 gap-6">
					{section === "general" ? (
						<EditorFormCard>
							<EditorTextControl
								name="title"
								label={translator.textFn("Title")}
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
								<EditorNumberControl
									label={translator.textFn("Width")}
									value={value.width}
									min={1}
									error={fieldErrorFn("width")}
									onChangeFn={(width) => {
										touchFieldFn("width");
										setValueFn({
											...value,
											width,
										});
									}}
								/>
								<EditorNumberControl
									label={translator.textFn("Height")}
									value={value.height}
									min={1}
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
						</EditorFormCard>
					) : (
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
					)}
				</div>
			</div>
		</EditorFormSectionPage>
	);
};
