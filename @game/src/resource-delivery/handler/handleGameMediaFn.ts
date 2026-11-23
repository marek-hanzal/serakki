import { Effect } from "effect";
import { z } from "zod";
import { OpaqueIdSchema } from "~/game-value/schema/OpaqueIdSchema";
import { JsonIdSchema } from "~/resource-delivery/schema/JsonIdSchema";
import type { GameLocalBackend } from "~/server/service/GameLocalBackend";
import { serveResourceFx } from "~/resource-delivery/fx/serveResourceFx";
const GameMediaRequestSchema = z.strictObject({
	sessionId: OpaqueIdSchema,
	resourceUid: JsonIdSchema,
});
export const handleGameMediaFn = async (request: Request, local: GameLocalBackend) => {
	const parsed = GameMediaRequestSchema.safeParse(
		Object.fromEntries(new URL(request.url).searchParams),
	);
	if (!parsed.success)
		return new Response(null, {
			status: 400,
		});
	const resource = local.games.readResourceFn(parsed.data.sessionId, parsed.data.resourceUid);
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
