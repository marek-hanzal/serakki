import { Cache, Clock, Effect, Exit, Option, Semaphore } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import { readRelatedGameFileRequestsFn } from "~/user-data/fn/readRelatedGameFileRequestsFn";
import { isReusableGameFileRequestFn } from "~/user-data/fn/isReusableGameFileRequestFn";

/** Covers the full ninety-second read retry budget plus transfer admission slack. */
export const remoteFileAccessRenewalMarginMs = 120_000;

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

/** One account-bound document retains grants only; every transfer still reads or mutates live S3. */
export const createRemoteFileAccessFx = Effect.fn("createRemoteFileAccessFx")(function* (
	connection: BackendConnection,
) {
	const signingFetchFn = yield* createRateLimitRetryFetchFx(connection.fetchFn);
	const gate = yield* Semaphore.make(1);
	const requestFx = Effect.fn("requestRemoteFileAccessFx")(function* (
		input: RemoteFileRequestSchema.Type | readonly RemoteFileRequestSchema.Type[],
	) {
		const metadata =
			"action" in input ? readSigningRequestFn(input) : input.map(readSigningRequestFn);
		const raw = yield* Effect.tryPromise(async (signal) => {
			const response = await signingFetchFn(`${connection.baseUrl}/my/files`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(metadata),
				signal,
			});
			if (!response.ok) throw response;
			const result: unknown = await response.json();
			return result;
		});
		return yield* Effect.try(() =>
			Array.isArray(input)
				? RemoteFileAccessSchema.array().length(input.length).parse(raw)
				: [
						RemoteFileAccessSchema.parse(raw),
					],
		);
	});
	const entryFx = (access: RemoteFileAccessSchema.Type) =>
		Clock.currentTimeMillis.pipe(
			Effect.map((now) => ({
				access,
				// Expiry belongs to the server's signing instant, never to response arrival.
				timeToLiveMs: Math.max(
					0,
					access.expiresAt * 1000 - now - remoteFileAccessRenewalMarginMs,
				),
			})),
		);
	const cache = yield* Cache.makeWith(
		(key: string) =>
			Effect.gen(function* () {
				const request = yield* Effect.try(() =>
					RemoteFileRequestSchema.parse(JSON.parse(key)),
				);
				const [access] = yield* requestFx(request);
				return yield* entryFx(access);
			}),
		{
			capacity: 256,
			timeToLive: (result) => (Exit.isSuccess(result) ? result.value.timeToLiveMs : 0),
		},
	);
	const signFilesFx = (inputs: readonly RemoteFileRequestSchema.Type[]) =>
		gate.withPermits(1)(
			Effect.gen(function* () {
				yield* connection.readyFx;
				const expanded = [
					...inputs,
				];
				const keys = new Set(inputs.map(readCacheKeyFn));
				for (const input of inputs) {
					for (const related of readRelatedGameFileRequestsFn(input)) {
						const key = readCacheKeyFn(related);
						if (key === undefined || keys.has(key)) continue;
						keys.add(key);
						expanded.push(related);
					}
				}
				const entries = yield* Effect.forEach(expanded, (input) =>
					Effect.gen(function* () {
						const key = readCacheKeyFn(input);
						const cached =
							key === undefined ? Option.none() : yield* Cache.getOption(cache, key);
						return {
							input,
							key,
							access: Option.getOrUndefined(cached)?.access,
						};
					}),
				);
				const missing = entries.filter((entry) => entry.access === undefined);
				for (let offset = 0; offset < missing.length; offset += 64) {
					const chunk = missing.slice(offset, offset + 64);
					const accesses = yield* requestFx(chunk.map((entry) => entry.input));
					for (const [index, entry] of chunk.entries()) {
						entry.access = accesses[index];
						if (entry.key !== undefined)
							yield* Cache.set(cache, entry.key, yield* entryFx(accesses[index]));
					}
				}
				return yield* Effect.try(() =>
					entries.slice(0, inputs.length).map((entry) => {
						if (entry.access === undefined)
							throw new Error("Missing remote file grant.");
						return entry.access;
					}),
				);
			}),
		);
	return {
		signFx: (input) =>
			readRelatedGameFileRequestsFn(input).length > 0
				? signFilesFx([
						input,
					]).pipe(Effect.map((accesses) => accesses[0]))
				: gate.withPermits(1)(
						Effect.gen(function* () {
							yield* connection.readyFx;
							const key = readCacheKeyFn(input);
							if (key !== undefined) return (yield* Cache.get(cache, key)).access;
							return (yield* requestFx(input))[0];
						}),
					),
		signFilesFx,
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
	}
}
