import { Effect, type FileSystem, type Path } from "effect";
import { LocalLayer } from "~/server/layer/LocalLayer";
import { BackendRequest } from "~/client/service/BackendRequest";
import { type GameLocalBackend } from "~/server/service/GameLocalBackend";
import { type LocalServices } from "~/server/type/LocalServices";
/** The permit owns admission. Cancellation retires queued work; accepted mutations settle completely. */
export const runLocalBackendFn = async <A, E>(
	{
		local,
		request,
	}: {
		readonly local: GameLocalBackend;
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
