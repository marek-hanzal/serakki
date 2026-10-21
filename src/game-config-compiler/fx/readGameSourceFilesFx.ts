import { Effect, FileSystem, Path } from "effect";

import { collectSourceFilesFx } from "~/game-config-source/fx/collectSourceFilesFx";
import { parseGameSourceFileFx } from "~/game-config-source/fx/parseGameSourceFileFx";
import { DiagnosticCodeEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticCodeEnumSchema";
import type { GameDiagnosticsSchema } from "~/game-config-diagnostic/schema/GameDiagnosticsSchema";
import { DiagnosticSeverityEnumSchema } from "~/game-config-diagnostic/schema/DiagnosticSeverityEnumSchema";
import { readPortableProjectFileCollisionFn } from "~/project-authoring/fn/readPortableProjectFileCollisionFn";

export namespace readGameSourceFilesFx {
	export interface Props {
		input: string;
	}
}

/** Reads the single authoring snapshot and checks declared media paths without reading bodies. */
export const readGameSourceFilesFx = Effect.fn("readGameSourceFilesFx")(function* ({
	input,
}: readGameSourceFilesFx.Props) {
	const files = yield* collectSourceFilesFx({
		input,
	});
	const path = yield* Path.Path;
	const fileSystem = yield* FileSystem.FileSystem;
	const projectPath = path.join(files.root, "project.json");
	const parsed: parseGameSourceFileFx.Result = files.json.includes(projectPath)
		? yield* parseGameSourceFileFx({
				path: projectPath,
				relative: "project.json",
				source: yield* fileSystem.readFileString(projectPath),
			})
		: ({
				diagnostics: [
					{
						code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
						severity: DiagnosticSeverityEnumSchema.enum.Error,
						path: [],
						source: projectPath,
						message: "The required project.json snapshot could not be read.",
						issueCode: "game-project-root-missing",
					},
				],
			} satisfies parseGameSourceFileFx.Result);
	const diagnostics: GameDiagnosticsSchema.Type = [
		...parsed.diagnostics,
	];
	const project = parsed.project;
	const resourcePaths = new Set(files.resources.map(({ path }) => path));
	const resources = (project?.resources ?? []).map((resource) => ({
		uid: resource.uid,
		type: resource.type,
		path: path.join(
			files.root,
			resource.type,
			`${resource.uid}.${resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif"}`,
		),
	}));
	const bodies = resources.flatMap((resource) =>
		(resource.type === "artwork" || resource.type === "image"
			? [
					resource.path,
					`${resource.path.slice(0, -".avif".length)}.pack.avif`,
				]
			: [
					resource.path,
				]
		).map((path) => ({
			resource,
			path,
		})),
	);
	const collision = readPortableProjectFileCollisionFn(bodies.map(({ path }) => path));
	if (collision !== undefined)
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"resources",
				resources.findIndex(
					(resource) =>
						resource ===
						bodies.findLast(({ path }) => path === collision.target)?.resource,
				),
				"uid",
			],
			source: projectPath,
			message: `Resource paths ${JSON.stringify(collision.previous)} and ${JSON.stringify(collision.target)} collide on a portable filesystem.`,
			issueCode: "resource-path-collision",
		});
	for (const { resource, path } of bodies) {
		if (resourcePaths.has(path)) continue;
		diagnostics.push({
			code: DiagnosticCodeEnumSchema.enum.SourceSchemaInvalid,
			severity: DiagnosticSeverityEnumSchema.enum.Error,
			path: [
				"resources",
				resource.uid,
			],
			source: projectPath,
			message: `Resource ${resource.uid} requires its body ${path}.`,
			issueCode: "resource-body-missing",
		});
	}
	return {
		root: files.root,
		sources:
			parsed.source !== undefined
				? [
						parsed.source,
					]
				: [],
		diagnostics,
		project,
		projectIdentity: parsed.projectIdentity,
		resources,
	};
});
