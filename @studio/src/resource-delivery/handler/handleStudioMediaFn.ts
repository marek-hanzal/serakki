import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { Effect } from "effect";
import { z } from "zod";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import type { StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { serveStudioResourceFx } from "~studio/resource-delivery/fx/serveStudioResourceFx";
const StudioMediaRequestSchema = z.strictObject({
	projectId: z.string().transform((value, context) => {
		try {
			return OpaqueIdSchema.parse(JSON.parse(value));
		} catch {
			context.addIssue({
				code: "custom",
				message: "Invalid project identity.",
			});
			return z.NEVER;
		}
	}),
	resourceUid: JsonIdSchema,
	version: z.string().min(1),
	body: z.literal("pack").optional(),
});
export const handleStudioMediaFn = async (request: Request, local: StudioLocalBackend) => {
	const parsed = StudioMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});

	const studio = local.projectBackend.ownership;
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
		return await Effect.runPromise(serveStudioResourceFx(request, resource), {
			signal: request.signal,
		});
	} catch {
		return new Response(null, {
			status: 404,
		});
	}
};
