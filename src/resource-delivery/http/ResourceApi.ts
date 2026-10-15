import { serveStatic } from "@hono/node-server/serve-static";
import { zValidator } from "@hono/zod-validator";
import { Effect } from "effect";
import { Hono, type Context } from "hono";
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, relative, resolve } from "node:path";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { IdSchema } from "~/game-value/schema/IdSchema";
import type { FilesystemGameDirectoryCatalog } from "~/game-catalog/filesystem/fx/createFilesystemGameDirectoryCatalogFx";
import type { EditorProjectServiceOwnership } from "~/project-authoring/service/EditorProjectServiceOwnership";
import type { ResourceTypeSchema } from "~/game-config-resource/schema/ResourceTypeSchema";
import { readResourceContentTypeFn } from "~/game-config-resource/fn/readResourceContentTypeFn";

export interface ResourceApiEnvironment {
	readonly Variables: {
		readonly runPromiseFn: <A, E>(operation: Effect.Effect<A, E, never>) => Promise<A>;
		readonly games: FilesystemGameDirectoryCatalog;
		readonly editorProjects: EditorProjectServiceOwnership;
	};
}

/** Admission supplies one exact path; Hono owns file stat, streaming, HEAD and range responses. */
const serveResourceFn = async (
	context: Context<ResourceApiEnvironment>,
	location: {
		readonly root: string;
		readonly path: string;
		readonly type: ResourceTypeSchema.Type;
	},
) => {
	const root = await realpath(location.root);
	const file = await realpath(location.path);
	const contained = relative(root, file);
	if (
		contained === "" ||
		contained.startsWith("..") ||
		isAbsolute(contained) ||
		file !== resolve(root, relative(location.root, location.path))
	)
		return context.notFound();
	if (!(await stat(file)).isFile()) return context.notFound();
	const response = await serveStatic<ResourceApiEnvironment>({
		path: file,
	})(context, async () => {});
	if (!(response instanceof Response)) return context.notFound();
	response.headers.set("Content-Type", readResourceContentTypeFn(location.type));
	response.headers.set("Cache-Control", "no-store");
	response.headers.set("X-Content-Type-Options", "nosniff");
	return response;
};

export const ResourceApi = new Hono<ResourceApiEnvironment>()
	.onError((_error, context) => context.notFound())
	.get(
		"/media/game",
		zValidator(
			"query",
			z
				.object({
					sessionId: IdSchema,
					resourceUid: JsonIdSchema,
				})
				.strict(),
		),
		async (context) => {
			const { sessionId, resourceUid } = context.req.valid("query");
			const resource = context.get("games").readResourceFn(sessionId, resourceUid);
			return resource === undefined ? context.notFound() : serveResourceFn(context, resource);
		},
	)
	.get(
		"/media/editor",
		zValidator(
			"query",
			z
				.object({
					projectId: JsonIdSchema,
					resourceUid: JsonIdSchema,
					version: z.string().min(1),
				})
				.strict(),
		),
		async (context) => {
			const editor = context.get("editorProjects");
			if (editor.type !== "ready") return context.notFound();
			const { projectId, resourceUid, version } = context.req.valid("query");
			const resource = await context.get("runPromiseFn")(
				editor.repository.readResourceLocationFx({
					projectId,
					resourceUid,
				}),
			);
			if (resource === null) return context.notFound();
			if (resource.version !== version)
				return context.text("Editor resource version is outdated.", 409);
			return serveResourceFn(context, resource);
		},
	);
