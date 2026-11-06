import { formatDiagnosticPathFn } from "~/game-config-diagnostic/fn/formatDiagnosticPathFn";
import { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";

import { SizeSchema } from "~/item-location/schema/SizeSchema";
import { ProjectAvatarKeys } from "~/project-authoring/constant/ProjectAvatarKeys";

export namespace prepareProjectConfigFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
	export interface Props {
		readonly candidate: GameConfigSchema.Type;
		readonly project: Pick<ProjectPayloadSchema.Type, "config" | "resources">;
		readonly scope?: "all" | "changed";
	}
	export interface Result {
		readonly config: GameConfigSchema.Type;
		readonly issues: readonly Issue[];
		readonly issueSummary: string;
	}
}

/** Unfinished references remain editable; changing startup or deleting their definitions rechecks them. */
const readStartupIssuesFn = (
	config: GameConfigSchema.Type,
	previous: ProjectPayloadSchema.Type["config"],
	checkAll: boolean,
	startChanged: boolean,
): prepareProjectConfigFn.Issue[] => {
	const issues: prepareProjectConfigFn.Issue[] = [];
	const spaceUids = new Set(config.spaces.map(({ uid }) => uid));
	const previousSpaceUids = new Set(previous.spaces.map(({ uid }) => uid));
	const mustResolveSpaceFn = (uid: string) =>
		checkAll || startChanged || previousSpaceUids.has(uid);
	for (const [index, uid] of config.start.initialSpaceUids.entries()) {
		if (spaceUids.has(uid) || !mustResolveSpaceFn(uid)) continue;
		issues.push({
			path: [
				"start",
				"initialSpaceUids",
				index,
			],
			message: "Select an existing Space.",
		});
	}
	const current = config.start.currentSpaceUid;
	if (!spaceUids.has(current) && mustResolveSpaceFn(current))
		issues.push({
			path: [
				"start",
				"currentSpaceUid",
			],
			message: "Select an existing starting Space.",
		});
	if ((checkAll || startChanged) && !config.start.initialSpaceUids.includes(current))
		issues.push({
			path: [
				"start",
				"currentSpaceUid",
			],
			message: "The starting Space must be initialized at startup.",
		});
	return issues;
};

/** Shared project rules: complete Studio forms check all fields; partial writes check changed sections. */
export const prepareProjectConfigFn = ({
	candidate,
	project,
	scope = "changed",
}: prepareProjectConfigFn.Props): prepareProjectConfigFn.Result => {
	const checkAll = scope === "all";
	const metaChanged = !equalProjectValueFn(candidate.meta, project.config.meta);
	const resourcesChanged = !equalProjectValueFn(candidate.resources, project.config.resources);
	const cursorsChanged = !equalProjectValueFn(candidate.cursors, project.config.cursors);
	const spacesChanged = !equalProjectValueFn(candidate.spaces, project.config.spaces);
	const startChanged = !equalProjectValueFn(candidate.start, project.config.start);
	const config =
		metaChanged && candidate.meta.introduction?.trim().length === 0
			? {
					...candidate,
					meta: {
						...candidate.meta,
						introduction: undefined,
					},
				}
			: candidate;
	const issues: prepareProjectConfigFn.Issue[] = [];
	if (checkAll || metaChanged) {
		const defaultSpaceSize = SizeSchema.safeParse(config.meta.defaultSpaceSize);
		if (!defaultSpaceSize.success)
			for (const issue of defaultSpaceSize.error.issues)
				issues.push({
					path: [
						"meta",
						"defaultSpaceSize",
						...issue.path,
					],
					message: issue.message,
				});
	}
	if (checkAll || resourcesChanged) {
		const resourceTypes = new Map(
			project.resources.map(({ uid, type }) => [
				uid,
				type,
			]),
		);
		if (resourceTypes.get(config.resources.hero) !== "image")
			issues.push({
				path: [
					"resources",
					"hero",
				],
				message: `Hero image ${config.resources.hero} does not exist in this project.`,
			});
		if (
			config.resources.icon !== undefined &&
			resourceTypes.get(config.resources.icon) !== "artwork"
		)
			issues.push({
				path: [
					"resources",
					"icon",
				],
				message: `Preview icon Artwork ${config.resources.icon} does not exist in this project.`,
			});
		const seenAvatars = new Set<string>();
		for (const slot of ProjectAvatarKeys) {
			const uid = config.resources[slot];
			if (uid === undefined) continue;
			if (resourceTypes.get(uid) !== "image")
				issues.push({
					path: [
						"resources",
						slot,
					],
					message: `Avatar image ${uid} does not exist in this project.`,
				});
			if (seenAvatars.has(uid))
				issues.push({
					path: [
						"resources",
						slot,
					],
					message: `Avatar image ${uid} is already selected.`,
				});
			seenAvatars.add(uid);
		}
	}
	if (checkAll || cursorsChanged) {
		for (const slot of CursorSlotEnumSchema.options) {
			const cursor = config.cursors[slot];
			if (
				cursor !== undefined &&
				!project.resources.some(
					({ uid, type }) => uid === cursor.artwork && type === "artwork",
				)
			)
				issues.push({
					path: [
						"cursors",
						slot,
						"artwork",
					],
					message: `Cursor Artwork ${cursor.artwork} does not exist in this project.`,
				});
		}
	}

	if (checkAll || startChanged || spacesChanged)
		issues.push(...readStartupIssuesFn(config, project.config, checkAll, startChanged));
	const removedItem = Array.from(project.config.itemById.keys()).some(
		(uid) => !Object.hasOwn(config.items, uid),
	);
	if (checkAll || spacesChanged || removedItem) {
		const previousSpaces = new Map(
			project.config.spaces?.map((space) => [
				space.uid,
				space,
			]),
		);
		config.spaces?.forEach((space, index) => {
			const changed = checkAll || !equalProjectValueFn(space, previousSpaces.get(space.uid));
			if (!changed && !removedItem) return;
			space.board.forEach((cell, cellIndex) => {
				if (Object.hasOwn(config.items, cell.itemUid)) return;
				// Unchanged Boards reject newly broken references while preserving unfinished drafts.
				if (!changed && !project.config.itemById.has(cell.itemUid)) return;
				issues.push({
					path: [
						"spaces",
						index,
						"board",
						cellIndex,
						"itemUid",
					],
					message: `Item ${cell.itemUid} does not exist in this project.`,
				});
			});
		});
	}
	return {
		config,
		issues,
		issueSummary: issues
			.slice(0, 3)
			.map((issue) => `${formatDiagnosticPathFn(issue.path)}: ${issue.message}`)
			.join("; "),
	};
};
