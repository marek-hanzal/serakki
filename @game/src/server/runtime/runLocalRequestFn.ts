import { Effect, type FileSystem, type Path } from "effect";
import { BackendRequest } from "~/client/service/BackendRequest";
import type { LocalBackend } from "~/server/service/LocalBackend";

/**
 * Runs one request on any desktop backend without application services. The permit owns
 * admission. Cancellation retires queued work; accepted mutations settle completely.
 */
export const runLocalRequestFn = async <A, E, Event>(
	{
		local,
		request,
	}: {
		readonly local: LocalBackend<Event>;
		readonly request: Request;
	},
	operation: Effect.Effect<A, E, BackendRequest | FileSystem.FileSystem | Path.Path>,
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
