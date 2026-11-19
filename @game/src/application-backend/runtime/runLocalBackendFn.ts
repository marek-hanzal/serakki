import { Effect, type FileSystem, type Path } from "effect";
import { LocalLayer } from "~/application-backend/layer/LocalLayer";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { type LocalServices } from "~/application-backend/type/LocalServices";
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
		readonly settle?: boolean;
	} = {},
): Promise<A> => {
	const clientId = request.headers.get("x-serakki-client") ?? "";
	if (!local.clients.isActiveFn(clientId))
		throw new Response("This application session was replaced.", {
			status: 410,
		});
	const provided = operation.pipe(
		Effect.provideService(BackendRequest, {
			clientId,
			isClientActiveFn: () => local.clients.isActiveFn(clientId),
		}),
		Effect.provide(LocalLayer(local)),
	);
	const accepted = options.settle ? Effect.uninterruptible(provided) : provided;
	const result = await local.runPromiseFn(local.clients.withActiveIdFx(clientId, accepted), {
		signal: request.signal,
	});
	if (result.type !== "accepted")
		throw new Response("The application session changed.", {
			status: 410,
		});
	return result.value;
};
