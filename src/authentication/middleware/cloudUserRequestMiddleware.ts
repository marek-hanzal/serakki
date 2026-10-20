import { createMiddleware } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
import { cloudDocumentSessionMiddleware } from "~/authentication/middleware/cloudDocumentSessionMiddleware";
/** Account APIs retain renewal → document constraint → budget → protected work ordering. */
export const cloudUserRequestMiddleware = createMiddleware()
	.middleware([
		cloudDocumentSessionMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const result = await cloudRuntime.runPromise(
			admitCloudUserRequestFx(context.cloud, context.user).pipe(Effect.result),
			{
				signal: context.request.signal,
			},
		);
		if (result._tag === "Failure") throw result.failure;
		return nextFn();
	});
