import { createServerFn } from "@tanstack/react-start";
import { cloudSessionMiddleware } from "~/authentication/middleware/cloudSessionMiddleware";
import { cloudRuntime } from "~/application-backend/runtime/cloudRuntime";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
export const authSessionFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudSessionMiddleware,
	])
	.handler(async ({ context: { cloud, request, user } }) => {
		await cloudRuntime.runPromise(admitCloudUserRequestFx(cloud, user), {
			signal: request.signal,
		});
		return user;
	});
