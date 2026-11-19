import { Effect, type FileSystem, type Path } from "effect";
import { BackendRequest } from "~studio/application-backend/service/BackendRequest";
import { type LocalBackend } from "~studio/application-backend/service/LocalBackend";
import { LocalLayer } from "~studio/application-backend/layer/LocalLayer";
import { type LocalServices } from "~studio/application-backend/type/LocalServices";
/** The permit owns admission. Cancellation retires queued work; accepted mutations settle completely. */
export const runLocalBackendFn = async <A, E>(
	{
		local,
		request,
	}: {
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
