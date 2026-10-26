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
	const templatesChanged = !equalProjectValueFn(candidate.templates, project.config.templates);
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
		const board = SizeSchema.safeParse(config.meta.board);
		if (!board.success)
			for (const issue of board.error.issues)
				issues.push({
					path: [
						"meta",
						"board",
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

	if (checkAll || startChanged || templatesChanged) {
		const templateUids = new Set(config.templates?.map(({ uid }) => uid) ?? []);
		const previousTemplateUids = new Set(project.config.templates?.map(({ uid }) => uid) ?? []);
		config.start.spaces.forEach((entry, index) => {
			const templateMissing = !templateUids.has(entry.templateUid);
			const affectedByEdit =
				checkAll || startChanged || previousTemplateUids.has(entry.templateUid);
			if (templateMissing && affectedByEdit)
				issues.push({
					path: [
						"start",
						"spaces",
						index,
						"templateUid",
					],
					message: "Select an existing template.",
				});
		});
	}
	if (checkAll || templatesChanged) {
		const previousTemplates = new Map(
			project.config.templates?.map((template) => [
				template.uid,
				template,
			]),
		);
		config.templates?.forEach((template, index) => {
			if (!checkAll && equalProjectValueFn(template, previousTemplates.get(template.uid)))
				return;
			template.board.forEach((cell, cellIndex) => {
				if (project.config.itemById.get(cell.itemUid) === undefined)
					issues.push({
						path: [
							"templates",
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
			.map((issue) => `${issue.path.join(".")}: ${issue.message}`)
			.join("; "),
	};
};
