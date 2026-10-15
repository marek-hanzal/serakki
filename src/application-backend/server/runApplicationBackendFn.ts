import { Effect } from "effect";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import type { ApplicationServices } from "~/application-backend/layer/ApplicationDataLayer";
import type { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { runLocalRequestFn } from "./runLocalBackendFn";

/** The framework has admitted identity; the Effect runtime owns execution and settlement. */
export const runApplicationBackendFn = async <A, E>(
	admitted: applicationRequestMiddleware.Request,
	operation: Effect.Effect<A, E, ApplicationServices | BackendRequest>,
	options: {
		readonly settle?: boolean;
		readonly persistence?: boolean;
	} = {},
): Promise<A> => {
	const { request } = admitted;
	if (admitted.type === "local")
		return runLocalRequestFn(admitted.local, operation, options, request);
	const { cloud, session } = admitted;
	if (options.persistence !== false && !cloud.databaseConfigured)
		throw new Response("Hosted persistence is unavailable.", {
			status: 503,
		});
	const provided = operation.pipe(
		Effect.provideService(BackendRequest, {
			request,
			clientId: request.headers.get("x-serakki-client") ?? "",
			clientGeneration: undefined,
			client: undefined,
			user: session.user,
			isClientActiveFn: () => true,
		}),
	);
	return cloudRuntime.runPromise(options.settle ? Effect.uninterruptible(provided) : provided, {
		signal: request.signal,
	});
};
