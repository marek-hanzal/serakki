import { useStore } from "@tanstack/react-form";
import { useCallback, useState } from "react";

import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { StudioFormValidationIssue } from "~/studio-control/type/StudioFormValidationIssue";
import type { ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";
import { assignProjectSpaceTemplateFn } from "~/project-authoring/fn/assignProjectSpaceTemplateFn";
import { useProjectFormSession } from "~/project-authoring/ui/useProjectFormSession";
import { AuthoredSpaceSchema } from "~/space/schema/AuthoredSpaceSchema";

export namespace useProjectBoardController {
	export interface Props {
		readonly initialSpace?: number;
	}

	export interface Output {
		readonly selectedSpace: number;
		readonly templateUid: string | undefined;
		readonly template: TemplateSchema.Type | undefined;
		readonly templates: ReadonlyArray<TemplateSchema.Type>;
		readonly error: string | undefined;
		readonly selectSpaceFn: (space: number) => void;
		readonly assignTemplateFn: (uid: string) => void;
		readonly changeCellsFn: (cells: ReadonlyArray<BoardGridCell>) => void;
	}
}

const ownsIssueFn = (
	issue: StudioFormValidationIssue,
	values: Pick<ProjectFormSchema.Type, "start" | "templates">,
	space: number,
	templateUid: string | undefined,
): boolean => {
	if (
		issue.path[0] === "start" &&
		issue.path[1] === "spaces" &&
		typeof issue.path[2] === "number"
	)
		return values.start.spaces[issue.path[2]]?.space === space;
	return (
		issue.path[0] === "templates" &&
		typeof issue.path[1] === "number" &&
		templateUid !== undefined &&
		values.templates[issue.path[1]]?.uid === templateUid
	);
};

const replaceTemplateBoardFn = (
	templates: ReadonlyArray<TemplateSchema.Type>,
	templateUid: string,
	cells: ReadonlyArray<BoardGridCell>,
): TemplateSchema.Type[] =>
	templates.map((entry) =>
		entry.uid === templateUid
			? {
					...entry,
					board: [
						...cells,
					],
				}
			: entry,
	);

/** Owns the selected initial space, invalid-space reveal, assignment and template board edits. */
export const useProjectBoardController = ({
	initialSpace,
}: useProjectBoardController.Props): useProjectBoardController.Output => {
	const { form, boardReveal, validationIssues, canEditFn } = useProjectFormSession();
	const start = useStore(form.store, (state) => state.values.start);
	const templates = useStore(form.store, (state) => state.values.templates);
	const [selection, setSelectionFn] = useState<{
		readonly form: typeof form;
		readonly reveal: typeof boardReveal;
		readonly space: number;
	}>(() => ({
		form,
		reveal: boardReveal,
		space: initialSpace ?? boardReveal?.space ?? start.currentSpace,
	}));
	// Form owns failed-Save reveals; only a subsequent manual choice overrides that exact request.
	const selectedSpace =
		selection.form === form && selection.reveal === boardReveal
			? selection.space
			: (boardReveal?.space ?? initialSpace ?? start.currentSpace);
	const templateUid = start.spaces.find((entry) => entry.space === selectedSpace)?.templateUid;
	const template = templates.find((entry) => entry.uid === templateUid);
	const firstIssue = validationIssues.find((issue) =>
		ownsIssueFn(
			issue,
			{
				start,
				templates,
			},
			selectedSpace,
			templateUid,
		),
	);
	const selectSpaceFn = useCallback(
		(space: number) => {
			if (canEditFn() && AuthoredSpaceSchema.safeParse(space).success)
				setSelectionFn({
					form,
					reveal: boardReveal,
					space,
				});
		},
		[
			canEditFn,
			form,
			boardReveal,
		],
	);
	const assignTemplateFn = useCallback(
		(uid: string) => {
			if (!canEditFn()) return;
			form.setFieldValue(
				"start.spaces",
				assignProjectSpaceTemplateFn(
					start.spaces,
					selectedSpace,
					uid === "" ? undefined : uid,
				),
			);
		},
		[
			form,
			canEditFn,
			selectedSpace,
			start.spaces,
		],
	);
	const changeCellsFn = useCallback(
		(cells: ReadonlyArray<BoardGridCell>) => {
			if (canEditFn() && template !== undefined)
				form.setFieldValue(
					"templates",
					replaceTemplateBoardFn(templates, template.uid, cells),
				);
		},
		[
			form,
			canEditFn,
			template,
			templates,
		],
	);
	return {
		selectedSpace,
		templateUid,
		template,
		templates,
		error: firstIssue?.message,
		selectSpaceFn,
		assignTemplateFn,
		changeCellsFn,
	};
};
