import { type ApplicationRequest } from "~/application-backend/type/ApplicationRequest";
import { Effect } from "effect";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { readLocalBackendFx } from "~/application-backend/fx/readLocalBackendFx";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";
const StudioMediaRequestSchema = z.strictObject({
	projectId: JsonIdSchema,
	resourceUid: JsonIdSchema,
	version: z.string().min(1),
	body: z.literal("pack").optional(),
});
export const handleStudioMediaFn = async (request: Request, admitted?: ApplicationRequest) => {
	const local = Effect.runSync(readLocalBackendFx);
	// Cloud media uses account-scoped signed redirects; this route only exposes native files.
	if (local === undefined)
		return new Response(null, {
			status: admitted?.type === "cloud" ? 404 : 401,
		});
	const parsed = StudioMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});

	const studio = local.backend.studioProjects;
	if (studio.type !== "ready")
		return new Response(null, {
			status: 404,
		});
	const resource = await local.runPromiseFn(
		studio.repository.readResourceLocationFx(parsed.data),
		{
			signal: request.signal,
		},
	);
	if (resource === null)
		return new Response(null, {
			status: 404,
		});
	if (resource.version !== parsed.data.version)
		return new Response("Studio resource version is outdated.", {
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
