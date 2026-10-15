import { Effect } from "effect";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { CloudBackend } from "~/application-backend/service/CloudBackend";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";

const EditorMediaRequestSchema = z.strictObject({
	projectId: JsonIdSchema,
	resourceUid: JsonIdSchema,
	version: z.string().min(1),
});
export const EditorMediaHandler = async (request: Request) => {
	const parsed = EditorMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});
	const local = Effect.runSync(readLocalBackendFx);
	if (local === undefined) {
		const cloud = await cloudRuntime.runPromise(CloudBackend);
		if (!cloud.databaseConfigured)
			return new Response(null, {
				status: 503,
			});
		// Project media retains its existing public grant boundary; game Pack publication owns its own assets.
		const url = await cloudRuntime.runPromise(cloud.readEditorResourceUrlFx(parsed.data), {
			signal: request.signal,
		});
		return url === null
			? new Response(null, {
					status: 404,
				})
			: new Response(null, {
					status: 307,
					headers: {
						Location: url,
						"Cache-Control": "no-store",
					},
				});
	}
	const editor = local.backend.editorProjects;
	if (editor.type !== "ready")
		return new Response(null, {
			status: 404,
		});
	const resource = await local.runPromiseFn(
		editor.repository.readResourceLocationFx(parsed.data),
		{
			signal: request.signal,
		},
	);
	if (resource === null)
		return new Response(null, {
			status: 404,
		});
	if (resource.version !== parsed.data.version)
		return new Response("Editor resource version is outdated.", {
			status: 409,
		});
	try {
		return await Effect.runPromise(serveResourceFx(request, resource), {
			signal: request.signal,
		});
	} catch {
		return new Response(null, {
			status: 404,
		});
	}
};
