import { Effect } from "effect";
import { RequestBodyError } from "~/application-backend/error/RequestBodyError";

/** Admission precedes Start JSON/FormData decoding, including chunked requests without a length. */
export const readBoundedCloudRequestFx = Effect.fn("readBoundedCloudRequestFx")(
	({ request, maxBytes }: { readonly request: Request; readonly maxBytes: number }) =>
		Effect.tryPromise({
			try: async (signal) => {
				if (request.body === null) return request;
				const length = request.headers.get("content-length");
				if (length !== null && Number(length) > maxBytes) {
					await request.body.cancel();
					throw new RequestBodyError({
						reason: "limit",
					});
				}
				const reader = request.body.getReader();
				const admittedSignal = AbortSignal.any([
					signal,
					request.signal,
					AbortSignal.timeout(15_000),
				]);
				const onAbortFn = () => {
					reader.cancel(admittedSignal.reason).catch(() => undefined);
				};
				admittedSignal.addEventListener("abort", onAbortFn, {
					once: true,
				});
				let complete = false;
				try {
					const chunks: Uint8Array[] = [];
					let size = 0;
					while (true) {
						admittedSignal.throwIfAborted();
						const chunk = await reader.read();
						admittedSignal.throwIfAborted();
						if (chunk.done) break;
						size += chunk.value.byteLength;
						if (size > maxBytes)
							throw new RequestBodyError({
								reason: "limit",
							});
						chunks.push(chunk.value);
					}
					const bytes = new Uint8Array(size);
					let offset = 0;
					for (const chunk of chunks) {
						bytes.set(chunk, offset);
						offset += chunk.byteLength;
					}
					const headers = new Headers(request.headers);
					headers.delete("transfer-encoding");
					headers.set("content-length", String(size));
					complete = true;
					return new Request(request, {
						headers,
						body: bytes,
					});
				} finally {
					admittedSignal.removeEventListener("abort", onAbortFn);
					if (!complete) await reader.cancel().catch(() => undefined);
					reader.releaseLock();
				}
			},
			catch: (cause) =>
				cause instanceof RequestBodyError
					? cause
					: new RequestBodyError({
							reason: "body",
						}),
		}),
);
