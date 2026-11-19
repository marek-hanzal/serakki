import { createMiddleware } from "@tanstack/react-start";
import { z } from "zod";
import { applicationHostMiddleware } from "~studio/application-backend/middleware/applicationHostMiddleware";

// Client open and close validate identity even when that client is not currently active.
export const clientIdentityMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const { local, request } = context.localRequest;
		return nextFn({
			context: {
				localClient: {
					local,
					request,
					clientId: z.uuid().parse(request.headers.get("x-serakki-client")),
				},
			},
		});
	});
