import { Effect } from "effect";
import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import { readGameLocalBackendFx } from "~/server/fx/readGameLocalBackendFx";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";
const GameMediaRequestSchema = z.strictObject({
	sessionId: OpaqueIdSchema,
	resourceUid: JsonIdSchema,
});
export const handleGameMediaFn = async (request: Request) => {
	const parsed = GameMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});
	const local = Effect.runSync(readGameLocalBackendFx);
	const resource = local?.games.readResourceFn(parsed.data.sessionId, parsed.data.resourceUid);
	if (resource === undefined)
		return new Response(null, {
			status: 404,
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
