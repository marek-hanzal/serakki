import { createServerFn } from "@tanstack/react-start";
import { cloudSessionMiddleware } from "~/authentication/middleware/cloudSessionMiddleware";
import { admitCloudUserRequestFx } from "~/application-backend/fx/admitCloudUserRequestFx";
export const authSessionFn = createServerFn({
	method: "GET",
})
	.middleware([
		cloudSessionMiddleware,
	])
	.handler(async ({ context: { cloud, cloudHost, request, user } }) => {
		await cloudHost.runPromiseFn(admitCloudUserRequestFx(cloud, user), {
			signal: request.signal,
		});
		return user;
	});
