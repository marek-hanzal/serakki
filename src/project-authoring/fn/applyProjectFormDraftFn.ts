import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { TemplateSchema } from "~/board-template/schema/TemplateSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createProjectConfigFn } from "~/project-authoring/fn/createProjectConfigFn";
import { readProjectFormValuesFn } from "~/project-authoring/fn/readProjectFormValuesFn";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";

const equalTemplateBoardFn = (
	left: TemplateSchema.Type["board"],
	right: TemplateSchema.Type["board"],
): boolean =>
	left.length === right.length &&
	left.every((cell, index) => {
		const other = right[index];
		return (
			other !== undefined &&
			cell.itemUid === other.itemUid &&
			cell.x === other.x &&
			cell.y === other.y
		);
	});

const equalTemplateFn = (left: TemplateSchema.Type, right: TemplateSchema.Type): boolean =>
	left.title === right.title &&
	left.width === right.width &&
	left.height === right.height &&
	equalTemplateBoardFn(left.board, right.board);

export namespace applyProjectFormDraftFn {
	export interface Output {
		readonly config: GameConfigSchema.Type;
		readonly missingTemplateUids: ReadonlyArray<string>;
		readonly missingStartSpaces: ReadonlyArray<number>;
	}
}

/** Applies only this draft's authored delta; admission must reject missing changed identities. */
export const applyProjectFormDraftFn = (
	project: Pick<ProjectPayloadSchema.Type, "config">,
	value: ProjectFormSchema.Type,
	baseline: ProjectFormSchema.Type,
): applyProjectFormDraftFn.Output => {
	const current = readProjectFormValuesFn(project);
	const next = structuredClone(current);
	if (value.start.time !== baseline.start.time) next.start.time = value.start.time;
	if (value.title !== baseline.title) next.title = value.title;
	if (value.icon !== baseline.icon) next.icon = value.icon;
	if (value.introduction !== baseline.introduction) next.introduction = value.introduction;
	if (value.hero !== baseline.hero) next.hero = value.hero;
	if (value.board.width !== baseline.board.width) next.board.width = value.board.width;
	if (value.board.height !== baseline.board.height) next.board.height = value.board.height;
	for (const slot of ProjectAvatarKeys) {
		if (value.avatars[slot] !== baseline.avatars[slot])
			next.avatars[slot] = value.avatars[slot];
	}
	if (value.start.currentSpace !== baseline.start.currentSpace)
		next.start.currentSpace = value.start.currentSpace;

	const baselineTemplates = new Map(
		baseline.templates.map((template) => [
			template.uid,
			template,
		]),
	);
	const draftTemplates = new Map(
		value.templates.map((template) => [
			template.uid,
			template,
		]),
	);
	const currentTemplateUids = new Set(current.templates.map((template) => template.uid));
	const missingTemplateUids: string[] = [];
	next.templates = current.templates.flatMap((template) => {
		const previous = baselineTemplates.get(template.uid);
		const draft = draftTemplates.get(template.uid);
		if (previous === undefined)
			return draft === undefined
				? [
						template,
					]
				: [
						draft,
					];
		if (draft === undefined) return [];
		return [
			{
				...template,
				title: draft.title === previous.title ? template.title : draft.title,
				width: draft.width === previous.width ? template.width : draft.width,
				height: draft.height === previous.height ? template.height : draft.height,
				board: equalTemplateBoardFn(previous.board, draft.board)
					? template.board
					: draft.board,
			},
		];
	});
	for (const template of value.templates) {
		if (currentTemplateUids.has(template.uid)) continue;
		const previous = baselineTemplates.get(template.uid);
		if (previous === undefined) next.templates.push(template);
		else if (!equalTemplateFn(previous, template)) missingTemplateUids.push(template.uid);
	}

	const baselineSpaces = new Map(
		baseline.start.spaces.map((entry) => [
			entry.space,
			entry,
		]),
	);
	const draftSpaces = new Map(
		value.start.spaces.map((entry) => [
			entry.space,
			entry,
		]),
	);
	const currentSpaces = new Set(current.start.spaces.map((entry) => entry.space));
	const missingStartSpaces: number[] = [];
	next.start.spaces = current.start.spaces.flatMap((entry) => {
		const previous = baselineSpaces.get(entry.space);
		const draft = draftSpaces.get(entry.space);
		if (previous === undefined)
			return draft === undefined
				? [
						entry,
					]
				: [
						draft,
					];
		if (draft === undefined) return [];
		return [
			previous.templateUid === draft.templateUid ? entry : draft,
		];
	});
	for (const entry of value.start.spaces) {
		if (currentSpaces.has(entry.space)) continue;
		const previous = baselineSpaces.get(entry.space);
		if (previous === undefined) next.start.spaces.push(entry);
		else if (previous.templateUid !== entry.templateUid) missingStartSpaces.push(entry.space);
	}

	return {
		config: structuredClone(createProjectConfigFn(project, next)),
		missingTemplateUids,
		missingStartSpaces,
	};
};
