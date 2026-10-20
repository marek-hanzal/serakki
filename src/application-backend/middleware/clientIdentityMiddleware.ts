import { createMiddleware } from "@tanstack/react-start";
import { z } from "zod";
import { applicationHostMiddleware } from "~/application-backend/middleware/applicationHostMiddleware";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
export // Opening admits a new native UUID; closing retains the same header boundary without requiring it to remain active.
const clientIdentityMiddleware = createMiddleware()
	.middleware([
		applicationHostMiddleware,
	])
	.server(({ context, next: nextFn }) => {
		const admitted = context.applicationRequest;
		const localClient:
			| {
					readonly local: LocalBackend;
					readonly request: Request;
					readonly clientId: string;
			  }
			| undefined =
			admitted.type === "local"
				? {
						local: admitted.local,
						request: admitted.request,
						clientId: z.uuid().parse(admitted.request.headers.get("x-serakki-client")),
					}
				: undefined;
		return nextFn({
			context: {
				localClient,
			},
		});
	});
