import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { SpaceSchema } from "~/space/schema/SpaceSchema";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createProjectConfigFn } from "~/project-authoring/fn/createProjectConfigFn";
import { readProjectFormValuesFn } from "~/project-authoring/fn/readProjectFormValuesFn";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";
import { type ProjectFormSchema } from "~/project-authoring/schema/ProjectFormSchema";

const equalSpaceBoardFn = (
	left: SpaceSchema.Type["board"],
	right: SpaceSchema.Type["board"],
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

const equalSpaceFn = (left: SpaceSchema.Type, right: SpaceSchema.Type): boolean =>
	left.title === right.title &&
	left.atmosphereUid === right.atmosphereUid &&
	left.width === right.width &&
	left.height === right.height &&
	equalSpaceMaskFn(left.mask, right.mask) &&
	equalSpaceBoardFn(left.board, right.board);

const equalSpaceMaskFn = (
	left: SpaceSchema.Type["mask"],
	right: SpaceSchema.Type["mask"],
): boolean =>
	left.length === right.length &&
	left.every((cell, index) => {
		const other = right[index];
		return other !== undefined && cell.x === other.x && cell.y === other.y;
	});

export namespace applyProjectFormDraftFn {
	export interface Output {
		readonly config: GameConfigSchema.Type;
		readonly missingSpaceUids: ReadonlyArray<string>;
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
	// biome-ignore lint/plugin/review-if-heavy-block: Each field is compared with its own baseline so saving one edit preserves unrelated updates in the current draft.
	if (value.defaultSpaceSize.width !== baseline.defaultSpaceSize.width)
		next.defaultSpaceSize.width = value.defaultSpaceSize.width;
	if (value.defaultSpaceSize.height !== baseline.defaultSpaceSize.height)
		next.defaultSpaceSize.height = value.defaultSpaceSize.height;
	for (const slot of ProjectAvatarKeys) {
		if (value.avatars[slot] !== baseline.avatars[slot])
			next.avatars[slot] = value.avatars[slot];
	}
	if (value.start.currentSpaceUid !== baseline.start.currentSpaceUid)
		next.start.currentSpaceUid = value.start.currentSpaceUid;

	const baselineSpaces = new Map(
		baseline.spaces.map((space) => [
			space.uid,
			space,
		]),
	);
	const draftSpaces = new Map(
		value.spaces.map((space) => [
			space.uid,
			space,
		]),
	);
	const currentSpaceUids = new Set(current.spaces.map((space) => space.uid));
	const missingSpaceUids: string[] = [];
	next.spaces = current.spaces.flatMap((space) => {
		const previous = baselineSpaces.get(space.uid);
		const draft = draftSpaces.get(space.uid);
		if (previous === undefined)
			return draft === undefined
				? [
						space,
					]
				: [
						draft,
					];
		if (draft === undefined) return [];
		return [
			{
				...space,
				title: draft.title === previous.title ? space.title : draft.title,
				atmosphereUid:
					draft.atmosphereUid === previous.atmosphereUid
						? space.atmosphereUid
						: draft.atmosphereUid,
				width: draft.width === previous.width ? space.width : draft.width,
				height: draft.height === previous.height ? space.height : draft.height,
				mask: equalSpaceMaskFn(previous.mask, draft.mask) ? space.mask : draft.mask,
				board: equalSpaceBoardFn(previous.board, draft.board) ? space.board : draft.board,
			},
		];
	});
	for (const space of value.spaces) {
		if (currentSpaceUids.has(space.uid)) continue;
		const previous = baselineSpaces.get(space.uid);
		if (previous === undefined) next.spaces.push(space);
		else if (!equalSpaceFn(previous, space)) missingSpaceUids.push(space.uid);
	}

	const baselineInitial = new Set(baseline.start.initialSpaceUids);
	const draftInitial = new Set(value.start.initialSpaceUids);
	next.start.initialSpaceUids = current.start.initialSpaceUids.filter(
		(uid) => !baselineInitial.has(uid) || draftInitial.has(uid),
	);
	for (const uid of value.start.initialSpaceUids)
		if (!baselineInitial.has(uid) && !next.start.initialSpaceUids.includes(uid))
			next.start.initialSpaceUids.push(uid);

	return {
		config: structuredClone(createProjectConfigFn(project, next)),
		missingSpaceUids,
	};
};
