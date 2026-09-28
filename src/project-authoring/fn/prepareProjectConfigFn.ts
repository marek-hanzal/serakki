import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { Project } from "~/project-authoring/type/Project";
import {
	EditorProjectSizeSchema,
	ProjectAvatarKeys,
} from "~/project-authoring/schema/ProjectFormSchema";

// Canonical project sections are JSON values; object key order is not a change.
const equalProjectValueFn = (left: unknown, right: unknown): boolean => {
	if (Object.is(left, right)) return true;
	if (left === null || right === null || typeof left !== "object" || typeof right !== "object")
		return false;
	if (Array.isArray(left) || Array.isArray(right))
		return (
			Array.isArray(left) &&
			Array.isArray(right) &&
			left.length === right.length &&
			left.every((value, index) => equalProjectValueFn(value, right[index]))
		);
	const leftRecord = left as Record<string, unknown>;
	const rightRecord = right as Record<string, unknown>;
	const keys = Object.keys(leftRecord);
	return (
		keys.length === Object.keys(rightRecord).length &&
		keys.every(
			(key) =>
				Object.hasOwn(rightRecord, key) &&
				equalProjectValueFn(leftRecord[key], rightRecord[key]),
		)
	);
};

export namespace prepareProjectConfigFn {
	export interface Issue {
		readonly path: readonly PropertyKey[];
		readonly message: string;
	}
	export interface Props {
		readonly candidate: GameConfigSchema.Type;
		readonly project: Pick<Project, "config" | "resources">;
		readonly scope?: "all" | "changed";
	}
	export interface Result {
		readonly config: GameConfigSchema.Type;
		readonly issues: readonly Issue[];
		readonly issueSummary: string;
	}
}

/** Shared project rules: complete Editor forms check all fields; partial writes check changed sections. */
export const prepareProjectConfigFn = ({
	candidate,
	project,
	scope = "changed",
}: prepareProjectConfigFn.Props): prepareProjectConfigFn.Result => {
	const checkAll = scope === "all";
	const metaChanged = !equalProjectValueFn(candidate.meta, project.config.meta);
	const resourcesChanged = !equalProjectValueFn(candidate.resources, project.config.resources);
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
		const board = EditorProjectSizeSchema.safeParse(config.meta.board);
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
				if (project.config.items[cell.itemUid] === undefined)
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
