import { Effect } from "effect";
import type { CloudBackend } from "~/application-backend/service/CloudBackend";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import { consumeUserRateLimitFx } from "~/user-rate-limit/fx/consumeUserRateLimitFx";
import { UserRateLimitError } from "~/user-rate-limit/error/UserRateLimitError";
import { measureCloudOperationFx } from "./measureCloudOperationFx";

/** Session cookies are already renewed; admission precedes every protected domain operation. */
export const admitCloudUserRequestFx = (cloud: CloudBackend, user: AuthenticatedUserSchema.Type) =>
	(cloud.databaseConfigured
		? consumeUserRateLimitFx({
				database: cloud.database,
				user,
			})
		: Effect.fail(
				new UserRateLimitError({
					reason: "unavailable",
					retryAfter: 5,
				}),
			)
	).pipe(
		(operation) => measureCloudOperationFx("database.request-budget", operation),
		Effect.mapError(
			(error) =>
				new Response(
					error.reason === "limit"
						? "Too many requests. Try again shortly."
						: "Request admission is currently unavailable.",
					{
						status: error.reason === "limit" ? 429 : 503,
						headers: {
							"Retry-After": String(error.retryAfter),
							"Cache-Control": "no-store",
							"Referrer-Policy": "no-referrer",
						},
					},
				),
		),
	);
