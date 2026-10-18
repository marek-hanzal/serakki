import { Effect } from "effect";
import { BackendRequest } from "~/application-backend/service/ApplicationBackend";
import { GameBackend } from "~/game-catalog/service/GameBackend";
import { DiagnosticDelivery } from "~/application-diagnostics/service/DiagnosticDelivery";
import type { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { cloudRuntime } from "~/application-backend/layer/CloudLayer";
import { runLocalRequestFn } from "./runLocalBackendFn";
import { EntitlementError } from "~/entitlement/error/EntitlementError";

/** The framework has admitted identity; the Effect runtime owns execution and settlement. */
export const runApplicationBackendFn = async <A, E>(
	admitted: applicationRequestMiddleware.Request,
	operation: Effect.Effect<A, E, GameBackend | DiagnosticDelivery | BackendRequest>,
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
	const bound = Effect.flatMap(cloud.createUserBackendFx(session.user.id), (backend) =>
		provided.pipe(
			Effect.provideService(GameBackend, backend.games),
			Effect.provideService(DiagnosticDelivery, {
				diagnostics: backend.diagnostics,
				writeIncidentFx: backend.writeIncidentFx,
			}),
		),
	);
	const result = await cloudRuntime.runPromise(
		(options.settle ? Effect.uninterruptible(bound) : bound).pipe(Effect.result),
		{
			signal: request.signal,
		},
	);
	if (result._tag === "Failure") {
		if (result.failure instanceof EntitlementError)
			throw new Response(result.failure.message, {
				status: result.failure.reason === "forbidden" ? 403 : 503,
			});
		throw result.failure;
	}
	return result.success;
};
