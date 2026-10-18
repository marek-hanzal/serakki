import { Effect } from "effect";
import { ReadableStream } from "node:stream/web";
import { limitRequestBody } from "srvx/body-limit";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";

/** The parser consumes one limited stream. Body failures override decoder error responses. */
export const withBoundedCloudRequestFx = Effect.fn("withBoundedCloudRequestFx")(
	<A>({
		request,
		maxBytes,
		handleRequestFn,
	}: {
		readonly request: Request;
		readonly maxBytes: number;
		readonly handleRequestFn: (request: Request) => Promise<A>;
	}) =>
		Effect.tryPromise({
			try: async (signal) => {
				if (request.body === null) return handleRequestFn(request);
				let failure: RequestBodyError | undefined;
				const limited = limitRequestBody(request, maxBytes, {
					createError: () =>
						(failure ??= new RequestBodyError({
							reason: "limit",
						})),
				});
				if (failure !== undefined) throw failure;
				const lifetime = new AbortController();
				const retired = new Error("Request handler settled.");
				// ReadableStream.from pulls lazily: early responses must not start and then
				// cancel srvx's Node body adapter before its queued input has arrived.
				const body = ReadableStream.from(
					(async function* () {
						try {
							const input = limited.body;
							if (input !== null)
								yield* input.pipeThrough(
									new TransformStream<Uint8Array, Uint8Array>(),
									{
										signal: AbortSignal.any([
											signal,
											request.signal,
											lifetime.signal,
											AbortSignal.timeout(15_000),
										]),
									},
								);
						} catch (cause) {
							if (cause === retired) return;
							failure ??=
								cause instanceof RequestBodyError
									? cause
									: new RequestBodyError({
											reason: "body",
										});
							throw failure;
						}
					})(),
				);
				// srvx's Node request is request-shaped, not a native Request constructor input.
				const options = {
					method: request.method,
					headers: request.headers,
					signal: request.signal,
					// biome-ignore lint/nursery/noUnsafeTypeAssertion: Node's native Web Stream emits these Uint8Array chunks; its separate BYOB declarations differ from DOM and DOM lacks from().
					body: body as globalThis.ReadableStream<Uint8Array>,
					duplex: "half",
				};
				const incoming = new Request(request.url, options);
				try {
					return await handleRequestFn(incoming);
				} finally {
					lifetime.abort(retired);
					if (!body.locked) await body.cancel(retired).catch(() => undefined);
					if (failure !== undefined) throw failure;
				}
			},
			catch: (cause) => cause,
		}),
);
