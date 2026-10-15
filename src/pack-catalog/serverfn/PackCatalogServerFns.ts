import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { Effect } from "effect";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";

const CatalogRequestSchema = z.strictObject({
	url: z.url(),
});
export const packCatalogFn = createServerFn({
	method: "GET",
})
	.middleware([
		applicationRequestMiddleware,
	])
	.validator(CatalogRequestSchema)
	.handler(async ({ data, context: { applicationRequest } }) => {
		if (applicationRequest.type !== "cloud")
			throw new Response("A cloud catalog is required.", {
				status: 503,
			});
		const result = await runApplicationBackendFn(
			applicationRequest,
			applicationRequest.cloud.readCatalogFx(data.url).pipe(Effect.result),
			{
				persistence: false,
			},
		);
		if (result._tag === "Failure")
			throw Response.json(
				{
					error: result.failure.message,
				},
				{
					status: result.failure.reason === "source" ? 400 : 503,
				},
			);
		return result.success;
	});
