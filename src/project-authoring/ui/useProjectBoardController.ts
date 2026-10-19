import { useStore } from "@tanstack/react-form";
import { useCallback, useEffect, useState } from "react";

import type { BoardGridCell } from "~/board-authoring/type/BoardGridCell";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { EditorFormValidationIssue } from "~/editor-control/type/EditorFormValidationIssue";
import type { StartSchema } from "~/game-start/schema/StartSchema";
import { assignProjectSpaceTemplateFn } from "~/project-authoring/fn/assignProjectSpaceTemplateFn";
import { useProjectFormSession } from "~/project-authoring/ui/ProjectFormContext";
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

const readInvalidSpaceFn = (
	issue: EditorFormValidationIssue | undefined,
	start: StartSchema.Type,
	templates: ReadonlyArray<TemplateSchema.Type>,
): number | undefined => {
	if (issue?.path[0] === "start" && typeof issue.path[2] === "number")
		return start.spaces[issue.path[2]]?.space;
	if (issue?.path[0] === "templates" && typeof issue.path[1] === "number") {
		const templateUid = templates[issue.path[1]]?.uid;
		return start.spaces.find((entry) => entry.templateUid === templateUid)?.space;
	}
	return undefined;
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
	const { form, validationIssues, canEditFn } = useProjectFormSession();
	const start = useStore(form.store, (state) => state.values.start);
	const templates = useStore(form.store, (state) => state.values.templates);
	const [selectedSpace, setSelectedSpaceFn] = useState(initialSpace ?? start.currentSpace);
	const templateUid = start.spaces.find((entry) => entry.space === selectedSpace)?.templateUid;
	const template = templates.find((entry) => entry.uid === templateUid);
	const firstIssue = validationIssues.find(
		(issue) => issue.path[0] === "start" || issue.path[0] === "templates",
	);
	const invalidSpace = readInvalidSpaceFn(firstIssue, start, templates);
	useEffect(() => {
		if (invalidSpace !== undefined) setSelectedSpaceFn(invalidSpace);
	}, [
		invalidSpace,
	]);
	const selectSpaceFn = useCallback(
		(space: number) => {
			if (canEditFn() && AuthoredSpaceSchema.safeParse(space).success)
				setSelectedSpaceFn(space);
		},
		[
			canEditFn,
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
