import { Effect } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";
import type { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";

/** Listing XML is an external boundary; invalid or foreign keys cannot become local paths. */
const readListPageFx = Effect.fn("readRemoteFileListPageFx")(
	(xml: string, accountPrefix: string, requestedPrefix: string) =>
		Effect.try(() => {
			const document = new DOMParser().parseFromString(xml, "application/xml");
			if (
				document.querySelector("parsererror") !== null ||
				document.documentElement.localName !== "ListBucketResult"
			)
				throw new Error("Invalid remote file listing.");
			const encoded = document.querySelector("EncodingType")?.textContent === "url";
			const files: RemoteFileSystem.File[] = [];
			for (const entry of document.querySelectorAll("Contents")) {
				const rawKey = entry.querySelector("Key")?.textContent ?? "";
				const key = encoded ? decodeURIComponent(rawKey) : rawKey;
				const rawSize = entry.querySelector("Size")?.textContent ?? "";
				const size = rawSize === "" ? Number.NaN : Number(rawSize);
				const modifiedAtMs = Date.parse(
					entry.querySelector("LastModified")?.textContent ?? "",
				);
				if (!key.startsWith(`${accountPrefix}${requestedPrefix}`))
					throw new Error("Invalid remote file path.");
				if (!Number.isSafeInteger(size) || size < 0 || !Number.isFinite(modifiedAtMs))
					throw new Error("Invalid remote file metadata.");
				if (key.endsWith("/")) continue;
				const etag = entry.querySelector("ETag")?.textContent;
				files.push({
					path: key.slice(accountPrefix.length),
					size,
					modifiedAtMs,
					...(etag
						? {
								etag,
							}
						: {}),
				});
			}
			const truncated = document.querySelector("IsTruncated")?.textContent;
			if (truncated !== "true" && truncated !== "false")
				throw new Error("Invalid remote file pagination.");
			const continuationToken =
				truncated === "true"
					? document.querySelector("NextContinuationToken")?.textContent
					: undefined;
			if (truncated === "true" && !continuationToken)
				throw new Error("Missing remote file continuation token.");
			return {
				files,
				continuationToken: continuationToken || undefined,
			};
		}),
);

/** The application authenticates metadata; file bytes and inventories travel directly to S3. */
export const createRemoteFileSystemFx = Effect.fn("createRemoteFileSystemFx")(function* (
	connection: BackendConnection,
	dataFetchFn?: typeof fetch,
) {
	const fetchFn = dataFetchFn ?? fetch;
	const signingFetchFn = yield* createRateLimitRetryFetchFx(connection.fetchFn);
	const readFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
	const requestSigningFx = Effect.fn("requestRemoteFileSigningFx")(function* (
		input: RemoteFileRequestSchema.Type | readonly RemoteFileRequestSchema.Type[],
	) {
		yield* connection.readyFx;
		return yield* Effect.tryPromise(async (signal) => {
			const response = await signingFetchFn(`${connection.baseUrl}/my/files`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(input),
				signal,
			});
			if (!response.ok) throw response;
			const result: unknown = await response.json();
			return result;
		});
	});
	const signFx = (input: RemoteFileRequestSchema.Type) =>
		requestSigningFx(input).pipe(
			Effect.flatMap((result) => Effect.try(() => RemoteFileAccessSchema.parse(result))),
		);
	const transferFx = Effect.fn("transferRemoteFileFx")(
		<A>(
			input: RemoteFileRequestSchema.Type,
			access: RemoteFileAccessSchema.Type,
			readResponseFn: (response: Response) => Promise<A>,
			body?: Uint8Array,
		) =>
			Effect.tryPromise({
				try: async (signal) => {
					const sendFn =
						input.action === "write" || input.action === "remove"
							? fetchFn
							: readFetchFn;
					const response = await sendFn(access.url, {
						method: access.method,
						credentials: "omit",
						cache: "no-store",
						headers:
							input.action === "write" && input.contentType !== undefined
								? {
										"Content-Type": input.contentType,
									}
								: undefined,
						body: body === undefined ? undefined : Uint8Array.from(body),
						signal,
					});
					if (
						!response.ok &&
						!(
							response.status === 404 &&
							(input.action === "read" ||
								input.action === "stat" ||
								input.action === "remove")
						)
					)
						throw response;
					return readResponseFn(response);
				},
				catch: (cause) => cause,
			}),
	);
	const requestFx = Effect.fn("requestRemoteFileFx")(function* <A>(
		input: RemoteFileRequestSchema.Type,
		readResponseFn: (response: Response) => Promise<A>,
		body?: Uint8Array,
	) {
		const access = yield* signFx(input);
		const value = yield* transferFx(input, access, readResponseFn, body);
		return {
			access,
			value,
		};
	});
	const requestFilesFx = Effect.fn("requestRemoteFilesFx")(function* <A>(
		files: readonly {
			readonly request: RemoteFileRequestSchema.Type;
			readonly bytes?: Uint8Array;
		}[],
		readResponseFn: (response: Response) => Promise<A>,
	) {
		const results: A[] = [];
		for (let offset = 0; offset < files.length; offset += 64) {
			const chunk = files.slice(offset, offset + 64);
			const raw = yield* requestSigningFx(chunk.map((file) => file.request));
			const accesses = yield* Effect.try(() =>
				RemoteFileAccessSchema.array().length(chunk.length).parse(raw),
			);
			const transferred = yield* Effect.forEach(
				chunk,
				(file, index) =>
					transferFx(file.request, accesses[index], readResponseFn, file.bytes),
				{
					concurrency: 8,
				},
			);
			results.push(...transferred);
		}
		return results;
	});
	const fileSystem: RemoteFileSystem = {
		readFx: Effect.fn("readRemoteFileFx")(function* (path) {
			const { value } = yield* requestFx(
				{
					action: "read",
					path,
				},
				async (response) =>
					response.status === 404 ? null : new Uint8Array(await response.arrayBuffer()),
			);
			return value;
		}),
		writeFx: Effect.fn("writeRemoteFileFx")(function* (path, bytes, contentType) {
			yield* requestFx(
				{
					action: "write",
					path,
					size: bytes.byteLength,
					...(contentType === undefined
						? {}
						: {
								contentType,
							}),
				},
				async () => {},
				bytes,
			);
		}),
		removeFx: Effect.fn("removeRemoteFileFx")(function* (path) {
			yield* requestFx(
				{
					action: "remove",
					path,
				},
				async () => {},
			);
		}),
		readFilesFx: Effect.fn("readRemoteFilesFx")(function* (paths) {
			const values = yield* requestFilesFx(
				paths.map((path) => ({
					request: {
						action: "read",
						path,
					},
				})),
				async (response) =>
					response.status === 404 ? null : new Uint8Array(await response.arrayBuffer()),
			);
			return new Map(
				paths.map((path, index) => [
					path,
					values[index],
				]),
			);
		}),
		writeFilesFx: (files) =>
			requestFilesFx(
				files.map((file) => ({
					request: {
						action: "write",
						path: file.path,
						size: file.bytes.byteLength,
						...(file.contentType === undefined
							? {}
							: {
									contentType: file.contentType,
								}),
					},
					bytes: file.bytes,
				})),
				async () => {},
			).pipe(Effect.asVoid),
		removeFilesFx: (paths) =>
			requestFilesFx(
				paths.map((path) => ({
					request: {
						action: "remove",
						path,
					},
				})),
				async () => {},
			).pipe(Effect.asVoid),
		statFx: Effect.fn("statRemoteFileFx")(function* (path) {
			const { value: response } = yield* requestFx(
				{
					action: "stat",
					path,
				},
				async (response) => response,
			);
			if (response.status === 404) return null;
			const rawSize = response.headers.get("content-length");
			const size = rawSize === null ? Number.NaN : Number(rawSize);
			const modifiedAtMs = Date.parse(response.headers.get("last-modified") ?? "");
			if (!Number.isSafeInteger(size) || size < 0 || !Number.isFinite(modifiedAtMs))
				return yield* Effect.fail(new Error("Invalid remote file metadata."));
			const etag = response.headers.get("etag");
			return {
				size,
				modifiedAtMs,
				...(etag === null
					? {}
					: {
							etag,
						}),
			};
		}),
		listFx: Effect.fn("listRemoteFilesFx")(function* (path) {
			const files: RemoteFileSystem.File[] = [];
			const tokens = new Set<string>();
			let continuationToken: string | undefined;
			do {
				const { access, value: xml } = yield* requestFx(
					{
						action: "list",
						path,
						...(continuationToken === undefined
							? {}
							: {
									continuationToken,
								}),
					},
					(response) => response.text(),
				);
				const page = yield* readListPageFx(xml, access.prefix, path);
				files.push(...page.files);
				continuationToken = page.continuationToken;
				if (continuationToken !== undefined) {
					if (tokens.has(continuationToken))
						return yield* Effect.fail(
							new Error("Remote file pagination repeated a token."),
						);
					tokens.add(continuationToken);
				}
			} while (continuationToken !== undefined);
			return files;
		}),
		urlFx: (path) =>
			connection.readyFx.pipe(
				Effect.andThen(
					Effect.try(
						() => `${connection.baseUrl}/my/files?path=${encodeURIComponent(path)}`,
					),
				),
			),
	};
	return fileSystem;
});
