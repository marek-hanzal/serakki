import { Effect } from "effect";
import { admitSerakkiVersionFx } from "~/application-version/fx/admitSerakkiVersionFx";
import { compileGameSourcesFx } from "~/game-config-compiler/fx/compileGameSourcesFx";
import { GameFileSchema } from "~/game-config-source/schema/GameFileSchema";
import { GameProjectManifestSchema } from "~/game-config-source/schema/GameProjectManifestSchema";
import { GameProjectJsonSchema } from "~/game-config-source/schema/GameProjectJsonSchema";
import { ItemFileSchema } from "~/game-config-source/schema/ItemFileSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { decodeGameProjectFileStemFn } from "~/game-config-source/fn/decodeGameProjectFileStemFn";
import { ResourceMetadataSchema } from "~/game-config-resource/schema/ResourceMetadataSchema";
import { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { NoteFileSchema } from "~/project-note/schema/NoteFileSchema";
import { NoteSchema } from "~/project-note/schema/NoteSchema";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import type { MemoryProjectResource } from "~/project-resource/type/MemoryProjectResource";
import { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { equalProjectValueFn } from "~/project-authoring/fn/equalProjectValueFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { assertUniqueLineUidsFx } from "~/project-authoring/fx/assertUniqueLineUidsFx";
import type { ProjectResourceSchema } from "~/project-authoring/schema/ProjectResourceSchema";

export namespace readRemoteProjectFx {
	export interface Project {
		readonly root: string;
		readonly project: ProjectPayloadSchema.Type;
		readonly notes: readonly NoteSchema.Type[];
		readonly files: ReadonlyMap<string, Uint8Array>;
		readonly sources: readonly MemoryProjectResource[];
	}
}

/** Reads the portable tree without fetching media bodies; metadata owns their URL versions. */
export const readRemoteProjectFx = Effect.fn("readRemoteProjectFx")(function* (
	fileSystem: RemoteFileSystem,
	root: string,
) {
	const inventory = yield* fileSystem.listFx(root);
	const files = new Map<string, Uint8Array>();
	const json = yield* fileSystem.readFilesFx(
		inventory
			.filter(({ path }) =>
				/^(?:(?:project|schema|game)\.json|(?:items|notes|artwork|image|music|sfx)\/.*\.json)$/.test(
					path.slice(root.length),
				),
			)
			.map(({ path }) => path),
	);
	const readJsonFx = (path: string) =>
		Effect.gen(function* () {
			const bytes = json.get(path);
			if (bytes === null || bytes === undefined)
				return yield* Effect.fail(new Error(`Project file ${path} is missing.`));
			files.set(path, bytes);
			return yield* Effect.try((): unknown => JSON.parse(new TextDecoder().decode(bytes)));
		});
	const marker = yield* readJsonFx(`${root}project.json`).pipe(
		Effect.flatMap((value) => Effect.try(() => GameProjectManifestSchema.parse(value))),
	);
	yield* admitSerakkiVersionFx("Editor project", marker.serakki);
	const schema = yield* readJsonFx(`${root}schema.json`);
	if (!equalProjectValueFn(schema, GameProjectJsonSchema))
		return yield* Effect.fail(
			new Error("The Editor game schema does not match the current project schema."),
		);
	const game = yield* readJsonFx(`${root}game.json`).pipe(
		Effect.flatMap((value) => Effect.try(() => GameFileSchema.parse(value))),
	);
	const { version, ...gameSource } = game;
	const itemSources = yield* Effect.forEach(
		inventory.filter(({ path }) => path.startsWith(`${root}items/`) && path.endsWith(".json")),
		({ path }) =>
			Effect.gen(function* () {
				const source = yield* readJsonFx(path).pipe(
					Effect.flatMap((value) => Effect.try(() => ItemFileSchema.parse(value))),
				);
				if (path !== `${root}items/${encodeGameProjectFileStemFn(source.item.uid)}.json`)
					return yield* Effect.fail(
						new Error(`Item ${path} does not match its immutable UID.`),
					);
				return {
					path,
					value: {
						$schema: source.$schema,
						items: {
							[source.item.uid]: source.item,
						},
					},
				};
			}),
		{
			concurrency: 8,
		},
	);
	const compilation = yield* compileGameSourcesFx([
		{
			path: `${root}game.json`,
			value: gameSource,
		},
		...itemSources,
	]);
	if (compilation.config === undefined)
		return yield* Effect.fail(
			new Error(compilation.diagnostics[0]?.message ?? "The Editor project is invalid."),
		);
	const config = compilation.config;
	yield* assertUniqueLineUidsFx(prepareGameConfigFn(config), "read-project");
	const resources = yield* Effect.forEach(
		inventory.filter(({ path }) => {
			const directory = path.slice(root.length).split("/")[0];
			const parsed = ResourceTypeSchema.safeParse(directory);
			return (
				parsed.success &&
				(path.endsWith(".json") ||
					path.endsWith(
						parsed.data === "artwork" || parsed.data === "image" ? ".avif" : ".ogg",
					))
			);
		}),
		(entry) =>
			Effect.gen(function* () {
				const relative = entry.path.slice(root.length);
				const [directory, name, extra] = relative.split("/");
				if (extra !== undefined)
					return yield* Effect.fail(
						new Error(`Resource ${entry.path} has an invalid filename.`),
					);
				const type = yield* Effect.try(() => ResourceTypeSchema.parse(directory));
				const extension = type === "artwork" || type === "image" ? ".avif" : ".ogg";
				if (name?.endsWith(".json")) {
					if (
						!inventory.some(
							({ path }) =>
								path === `${root}${type}/${name.slice(0, -5)}${extension}`,
						)
					)
						return yield* Effect.fail(
							new Error(`Resource metadata ${entry.path} has no paired body.`),
						);
					return undefined;
				}
				if (name === undefined || !name.endsWith(extension))
					return yield* Effect.fail(
						new Error(`Resource ${entry.path} has an invalid filename.`),
					);
				const uid = name.slice(0, -extension.length);
				const metadata = yield* readJsonFx(`${root}${type}/${uid}.json`).pipe(
					Effect.flatMap((value) =>
						Effect.try(() => ResourceMetadataSchema.parse(value)),
					),
				);
				return {
					uid,
					type,
					title: metadata.title,
					size: entry.size,
					version: `${entry.size}:${entry.modifiedAtMs}:${entry.etag ?? ""}`,
				} satisfies ProjectResourceSchema.Type;
			}),
		{
			concurrency: 8,
		},
	).pipe(Effect.map((values) => values.filter((value) => value !== undefined)));
	if (new Set(resources.map(({ uid }) => uid)).size !== resources.length)
		return yield* Effect.fail(new Error("Editor resource UIDs are duplicated."));
	const notes = yield* Effect.forEach(
		inventory.filter(({ path }) => path.startsWith(`${root}notes/`) && path.endsWith(".json")),
		({ path }) =>
			Effect.gen(function* () {
				const stem = path.slice(`${root}notes/`.length, -5);
				const noteId = decodeGameProjectFileStemFn(stem);
				if (noteId === undefined || encodeGameProjectFileStemFn(noteId) !== stem)
					return yield* Effect.fail(new Error(`Note ${path} has an invalid identity.`));
				const body = yield* readJsonFx(path).pipe(
					Effect.flatMap((value) => Effect.try(() => NoteFileSchema.parse(value))),
				);
				return yield* Effect.try(() =>
					NoteSchema.parse({
						...body,
						noteId,
						projectId: config.meta.id,
					}),
				);
			}),
		{
			concurrency: 8,
		},
	);
	const project = yield* Effect.try(() =>
		ProjectPayloadSchema.parse({
			projectId: config.meta.id,
			title: config.meta.title,
			version,
			createdAtMs: marker.revision,
			updatedAtMs: marker.revision,
			revision: marker.revision,
			config,
			resources,
		}),
	);
	const sources = yield* Effect.forEach(
		resources,
		(resource) =>
			fileSystem
				.urlFx(
					`${root}${resource.type}/${resource.uid}${resource.type === "artwork" || resource.type === "image" ? ".avif" : ".ogg"}`,
				)
				.pipe(
					Effect.map(
						(url): MemoryProjectResource => ({
							identity: {
								projectId: project.projectId,
								resourceUid: resource.uid,
								version: resource.version,
							},
							source: {
								url: `${url}${url.includes("?") ? "&" : "?"}version=${encodeURIComponent(resource.version)}`,
							},
						}),
					),
				),
		{
			concurrency: 8,
		},
	);
	return {
		root,
		project,
		notes: notes.sort(
			(left, right) =>
				right.updatedAtMs - left.updatedAtMs || right.noteId.localeCompare(left.noteId),
		),
		files,
		sources,
	} satisfies readRemoteProjectFx.Project;
});
