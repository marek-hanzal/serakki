import { Effect } from "effect";
import type { CloudBackend } from "~/application-backend/service/CloudBackend";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { admitUserRequestFx } from "~/user-admission/fx/admitUserRequestFx";
import { UserAdmissionError } from "~/user-admission/error/UserAdmissionError";
import { measureCloudOperationFx } from "./measureCloudOperationFx";

/** Session cookies are already renewed; admission precedes every protected domain operation. */
export const admitCloudUserRequestFx = (cloud: CloudBackend, user: AuthenticatedUserSchema.Type) =>
	(cloud.databaseConfigured
		? admitUserRequestFx({
				database: cloud.database,
				user,
			})
		: Effect.fail(
				new UserAdmissionError({
					reason: "unavailable",
					retryAfter: 5,
				}),
			)
	).pipe(
		(operation) => measureCloudOperationFx("database.request-budget", operation),
		Effect.mapError((error) => {
			if (error.reason === "blocked")
				return new Response("Account access is disabled.", {
					status: 403,
					headers: {
						"Cache-Control": "no-store",
						"Referrer-Policy": "no-referrer",
					},
				});
			return new Response(
				error.reason === "limit"
					? "Too many requests. Try again shortly."
					: "Request admission is currently unavailable.",
				{
					status: error.reason === "limit" ? 429 : 503,
					headers: {
						"Retry-After": String(error.retryAfter ?? 5),
						"Cache-Control": "no-store",
						"Referrer-Policy": "no-referrer",
					},
				},
			);
		}),
	);
