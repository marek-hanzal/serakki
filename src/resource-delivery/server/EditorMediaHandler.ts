import { Effect } from "effect";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { readLocalBackendFx } from "~/application-backend/layer/LocalLayer";
import type { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";

const EditorMediaRequestSchema = z.strictObject({
	projectId: JsonIdSchema,
	resourceUid: JsonIdSchema,
	version: z.string().min(1),
});
export const EditorMediaHandler = async (
	request: Request,
	admitted?: applicationRequestMiddleware.Request,
) => {
	const local = Effect.runSync(readLocalBackendFx);
	// Cloud media uses account-scoped signed redirects; this route only exposes native files.
	if (local === undefined)
		return new Response(null, {
			status: admitted?.type === "cloud" ? 404 : 401,
		});
	const parsed = EditorMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});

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
