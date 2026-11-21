import { Effect, type FileSystem, type Path } from "effect";
import { match } from "ts-pattern";
import { StudioRequest } from "~studio/client/service/StudioRequest";
import { type StudioLocalBackend } from "~studio/server/service/StudioLocalBackend";
import { LocalLayer } from "~studio/server/layer/LocalLayer";
import { type LocalServices } from "~studio/server/type/LocalServices";

type Binding<A> =
	| {
			readonly type: "accepted";
			readonly value: A;
	  }
	| {
			readonly type: "reconnected";
	  };

/** The permit owns admission. Cancellation retires queued work; accepted mutations settle completely. */
export const runLocalBackendFn = async <A, E>(
	{
		local,
		request,
	}: {
		readonly local: StudioLocalBackend;
		readonly request: Request;
	},
	operation: Effect.Effect<
		A,
		E,
		LocalServices | StudioRequest | FileSystem.FileSystem | Path.Path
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
		Effect.provideService(StudioRequest, {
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
	// Event requests bind to their connection: under the same permit, a newer generation rejects them.
	const bound = Effect.suspend(
		(): Effect.Effect<Binding<A>, E, FileSystem.FileSystem | Path.Path> =>
			options.events && client !== undefined && local.clients.readFn(clientId) !== client
				? Effect.succeed({
						type: "reconnected",
					})
				: accepted.pipe(
						Effect.map(
							(value): Binding<A> => ({
								type: "accepted",
								value,
							}),
						),
					),
	);
	const result = await local.runPromiseFn(local.clients.withActiveIdFx(clientId, bound), {
		signal: request.signal,
	});
	return match(result)
		.with(
			{
				type: "accepted",
				value: {
					type: "accepted",
				},
			},
			({ value }) => value.value,
		)
		.with(
			{
				type: "replaced",
			},
			() => {
				throw new Response("The application session changed.", {
					status: 410,
				});
			},
		)
		.with(
			{
				type: "accepted",
				value: {
					type: "reconnected",
				},
			},
			() => {
				throw new Response("The application session changed.", {
					status: 409,
				});
			},
		)
		.exhaustive();
};
