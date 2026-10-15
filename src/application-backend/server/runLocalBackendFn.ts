import { Effect, type FileSystem, type Path } from "effect";
import {
	BackendRequest,
	type LocalBackend,
} from "~/application-backend/service/ApplicationBackend";
import { LocalLayer, type LocalServices } from "~/application-backend/layer/LocalLayer";

/** The permit owns admission. Cancellation retires queued work; accepted mutations settle completely. */
export const runLocalRequestFn = async <A, E>(
	local: LocalBackend,
	operation: Effect.Effect<
		A,
		E,
		LocalServices | BackendRequest | FileSystem.FileSystem | Path.Path
	>,
	options: {
		readonly events?: boolean;
		readonly settle?: boolean;
	},
	request: Request,
): Promise<A> => {
	const clientId = request.headers.get("x-serakki-client") ?? "";
	if (!local.clients.isActiveFn(clientId))
		throw new Response("This application session was replaced.", {
			status: 410,
		});
	const generation = request.headers.get("x-serakki-generation") ?? undefined;
	const client =
		generation === undefined ? undefined : local.clients.readFn(clientId, generation);
	if (options.events && client === undefined)
		throw new Response(
			"The backend connection changed. Reread current state before retrying.",
			{
				status: 409,
			},
		);
	const provided = operation.pipe(
		Effect.provideService(BackendRequest, {
			request,
			clientId,
			clientGeneration: client?.generation,
			client,
			user: undefined,
			isClientActiveFn: () =>
				local.clients.isActiveFn(clientId) &&
				(!options.events || local.clients.readFn(clientId) === client),
		}),
		Effect.provide(LocalLayer(local)),
	);
	const accepted = options.settle ? Effect.uninterruptible(provided) : provided;
	const result = await local.runPromiseFn(
		options.events && client !== undefined
			? local.clients.withActiveFx(client, accepted)
			: local.clients.withActiveIdFx(clientId, accepted),
		{
			signal: request.signal,
		},
	);
	if (result.type !== "accepted")
		throw new Response("The application session changed.", {
			status: result.type === "replaced" ? 410 : 409,
		});
	return result.value;
};

/** Native server functions cannot acquire filesystem capabilities in a cloud process. */
export const runLocalBackendFn = <A, E>(
	admitted: {
		readonly local: LocalBackend;
		readonly request: Request;
	},
	operation: Effect.Effect<
		A,
		E,
		LocalServices | BackendRequest | FileSystem.FileSystem | Path.Path
	>,
	options: {
		readonly events?: boolean;
		readonly settle?: boolean;
	} = {},
): Promise<A> => runLocalRequestFn(admitted.local, operation, options, admitted.request);
