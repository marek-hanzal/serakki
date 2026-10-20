import { createMiddleware } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
import { applicationHostMiddleware } from "~/application-backend/middleware/applicationHostMiddleware";
/** Native media keeps its launch grant; cloud product requests spend one verified-account budget. */
export const applicationRateLimitMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		if (admitted.type === "cloud") {
			const result = await cloudRuntime.runPromise(
				admitCloudUserRequestFx(admitted.cloud, admitted.session.user).pipe(Effect.result),
				{
					signal: admitted.request.signal,
				},
			);
			if (result._tag === "Failure") throw result.failure;
		}
		return nextFn();
	});
