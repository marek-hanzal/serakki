import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { readRelatedGameFileRequestsFn } from "~/user-data/fn/readRelatedGameFileRequestsFn";
import { isReusableGameFileRequestFn } from "~/user-data/fn/isReusableGameFileRequestFn";
import { createSignedAccessFx } from "~/signed-access/fx/createSignedAccessFx";

const readSigningRequestFn = (
	request: RemoteFileRequestSchema.Type,
): RemoteFileRequestSchema.Type =>
	request.action === "write" && isReusableGameFileRequestFn(request)
		? {
				...request,
				size: undefined,
			}
		: request;

const readCacheKeyFn = (request: RemoteFileRequestSchema.Type): string | undefined =>
	isReusableGameFileRequestFn(request)
		? JSON.stringify(readSigningRequestFn(request))
		: undefined;

/** Account file policy supplies exact requests; signed access owns their shared renewal lifecycle. */
export const createRemoteFileAccessFx = Effect.fn("createRemoteFileAccessFx")(function* (
	connection: BackendConnection,
) {
	const signingFetchFn = yield* createRateLimitRetryFetchFx(connection.fetchFn);
	const access = yield* createSignedAccessFx({
		keyFn: readCacheKeyFn,
		readyFx: connection.readyFx,
		acquireFx: (inputs: readonly RemoteFileRequestSchema.Type[]) =>
			Effect.gen(function* () {
				const accesses: RemoteFileAccessSchema.Type[] = [];
				for (let offset = 0; offset < inputs.length; offset += 64) {
					const chunk = inputs.slice(offset, offset + 64).map(readSigningRequestFn);
					const raw = yield* Effect.tryPromise(async (signal) => {
						const response = await signingFetchFn(`${connection.baseUrl}/my/files`, {
							method: "POST",
							headers: {
								"Content-Type": "application/json",
							},
							body: JSON.stringify(chunk.length === 1 ? chunk[0] : chunk),
							signal,
						});
						if (!response.ok) throw response;
						const result: unknown = await response.json();
						return result;
					});
					const parsed = yield* Effect.try(() =>
						chunk.length === 1
							? [
									RemoteFileAccessSchema.parse(raw),
								]
							: RemoteFileAccessSchema.array().length(chunk.length).parse(raw),
					);
					accesses.push(...parsed);
				}
				return accesses;
			}),
	});
	const signFilesFx = (inputs: readonly RemoteFileRequestSchema.Type[]) =>
		Effect.gen(function* () {
			const expanded = [
				...inputs,
			];
			const keys = new Set(inputs.map(readCacheKeyFn));
			for (const input of inputs)
				for (const related of readRelatedGameFileRequestsFn(input)) {
					const key = readCacheKeyFn(related);
					if (key === undefined || keys.has(key)) continue;
					keys.add(key);
					expanded.push(related);
				}
			return (yield* access.readAllFx(expanded)).slice(0, inputs.length);
		});
	return {
		signFx: (input) =>
			readRelatedGameFileRequestsFn(input).length > 0
				? signFilesFx([
						input,
					]).pipe(Effect.map(([value]) => value))
				: access.readFx(input),
		signFilesFx,
		useFx: access.useFx,
	} satisfies createRemoteFileAccessFx.Output;
});
export namespace createRemoteFileAccessFx {
	export interface Output {
		readonly signFx: (
			input: RemoteFileRequestSchema.Type,
		) => Effect.Effect<RemoteFileAccessSchema.Type, unknown>;
		readonly signFilesFx: (
			inputs: readonly RemoteFileRequestSchema.Type[],
		) => Effect.Effect<readonly RemoteFileAccessSchema.Type[], unknown>;
		readonly useFx: createSignedAccessFx.Output<
			RemoteFileRequestSchema.Type,
			RemoteFileAccessSchema.Type
		>["useFx"];
	}
}
