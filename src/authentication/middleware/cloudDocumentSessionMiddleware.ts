import { createMiddleware } from "@tanstack/react-start";
import { Effect } from "effect";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { assertDocumentAccountFx } from "~/authentication/fx/assertDocumentAccountFx";
import { cloudSessionMiddleware } from "~/authentication/middleware/cloudSessionMiddleware";
/** Protected document operations bind their original account before budget or domain admission. */
export const cloudDocumentSessionMiddleware = createMiddleware()
	.middleware([
		cloudSessionMiddleware,
	])
	.server(async ({ context, next: nextFn }) => {
		const result = await cloudRuntime.runPromise(
			assertDocumentAccountFx(context.request, context.user).pipe(Effect.result),
			{
				signal: context.request.signal,
			},
		);
		if (result._tag === "Failure") throw result.failure;
		return nextFn();
	});
