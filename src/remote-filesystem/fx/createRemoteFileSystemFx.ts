import { Cause, Data, Effect, Result } from "effect";
import type { BackendConnection } from "~/backend-connection/service/BackendConnection";
import type { RemoteFileAccessSchema } from "~/remote-filesystem/schema/RemoteFileAccessSchema";
import { RemoteFileRequestSchema } from "~/remote-filesystem/schema/RemoteFileRequestSchema";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { createRateLimitRetryFetchFx } from "~/backend-connection/fx/createRateLimitRetryFetchFx";
import { createRemoteFileAccessFx } from "~/remote-filesystem/fx/createRemoteFileAccessFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import { createUserDataMediaAccessFx } from "~/user-data/fx/createUserDataMediaAccessFx";
import { readUserDataPrefixFn } from "~/user-data/fn/readUserDataPrefixFn";

interface FileRequest {
	readonly request: RemoteFileRequestSchema.Type;
	readonly bytes?: Uint8Array;
}

/** Only S3 read/body failures carry this provenance through grant renewal and retry. */
class FileReadFailure extends Data.TaggedError("FileReadFailure")<{
	readonly cause: unknown;
}> {}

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
	documentAccount?: IdSchema.Type,
) {
	const fetchFn = dataFetchFn ?? fetch;
	const mediaUrlFx =
		documentAccount === undefined
			? undefined
			: yield* createUserDataMediaAccessFx(connection, documentAccount);
	const { signFx, signFilesFx, useFx } = yield* createRemoteFileAccessFx(connection);
	const readFetchFn = yield* createRateLimitRetryFetchFx(fetchFn);
	const transferFx = Effect.fn("transferRemoteFileFx")(function* <A>(
		input: RemoteFileRequestSchema.Type,
		access: RemoteFileAccessSchema.Type,
		readResponseFn: (response: Response) => Promise<A>,
		body?: Uint8Array,
	) {
		return yield* useFx(
			input,
			(currentAccess) =>
				Effect.gen(function* () {
					const requestController = new AbortController();
					return yield* Effect.tryPromise({
						try: async () => {
							const sendFn =
								input.action === "write" || input.action === "remove"
									? fetchFn
									: readFetchFn;
							const response = await sendFn(currentAccess.url, {
								method: currentAccess.method,
								credentials: "omit",
								cache: "no-store",
								headers:
									input.action === "write" && input.contentType !== undefined
										? {
												"Content-Type": input.contentType,
											}
										: undefined,
								body: body === undefined ? undefined : Uint8Array.from(body),
								signal: requestController.signal,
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
						catch: (cause) =>
							input.action === "read"
								? new FileReadFailure({
										cause,
									})
								: cause,
					}).pipe(
						// Reads own the full body; header-only results and rejections retire the unused transfer.
						Effect.ensuring(Effect.sync(() => requestController.abort())),
					);
				}),
			{
				access,
				retryRead:
					input.action === "read" || input.action === "stat" || input.action === "list",
			},
		);
	});
	const requestFx = Effect.fn("requestRemoteFileFx")(function* <A>(
		input: RemoteFileRequestSchema.Type,
		readResponseFn: (response: Response) => Promise<A>,
		body?: Uint8Array,
	) {
		const access = yield* signFx(input);
		const value = yield* transferFx(input, access, readResponseFn, body).pipe(
			Effect.catchIf(
				(error): error is FileReadFailure => error instanceof FileReadFailure,
				(error) => Effect.fail(error.cause),
			),
		);
		return {
			access,
			value,
		};
	});
	const requestFilesFx = Effect.fn("requestRemoteFilesFx")(function* <A>(
		files: readonly FileRequest[],
		transferFileFx: (
			file: FileRequest,
			access: RemoteFileAccessSchema.Type,
		) => Effect.Effect<A, unknown>,
	) {
		const results: A[] = [];
		for (let offset = 0; offset < files.length; offset += 64) {
			const chunk = files.slice(offset, offset + 64);
			const accesses = yield* signFilesFx(chunk.map((file) => file.request));
			const transferred = yield* Effect.forEach(
				chunk,
				(file, index) => transferFileFx(file, accesses[index]),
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
			yield* connection.readyFx;
			const prefix =
				documentAccount === undefined ? "" : readUserDataPrefixFn(documentAccount);
			if (prefix === undefined)
				return yield* Effect.fail(new Error("Invalid account storage identity."));
			const results = new Map<string, Result.Result<Uint8Array | null, unknown>>();
			const files: FileRequest[] = [];
			for (const path of paths) {
				const request = yield* Effect.try(() => {
					const parsed = RemoteFileRequestSchema.parse({
						action: "read",
						path,
					});
					// A malformed discovered key must not poison metadata signing for healthy files.
					if (new TextEncoder().encode(`${prefix}${path}`).byteLength > 1024)
						throw new Error("Account file key exceeds the S3 byte limit.");
					return parsed;
				}).pipe(Effect.result);
				if (Result.isFailure(request)) results.set(path, Result.fail(request.failure));
				else
					files.push({
						request: request.success,
					});
			}
			const values = yield* requestFilesFx(files, (file, access) =>
				transferFx(file.request, access, async (response) =>
					response.status === 404 ? null : new Uint8Array(await response.arrayBuffer()),
				).pipe(
					Effect.map(Result.succeed),
					Effect.catchCause((cause) => {
						if (Cause.hasDies(cause) || Cause.hasInterrupts(cause))
							return Effect.failCause(cause);
						const error = Cause.findError(cause);
						return Result.isSuccess(error) && error.success instanceof FileReadFailure
							? Effect.succeed(Result.fail(error.success.cause))
							: Effect.failCause(cause);
					}),
				),
			);
			yield* connection.readyFx;
			for (const [index, file] of files.entries())
				results.set(file.request.path, values[index]);
			return results;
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
				(file, access) => transferFx(file.request, access, async () => {}, file.bytes),
			).pipe(Effect.asVoid),
		removeFilesFx: (paths) =>
			requestFilesFx(
				paths.map((path) => ({
					request: {
						action: "remove",
						path,
					},
				})),
				(file, access) => transferFx(file.request, access, async () => {}),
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
		urlFx: (path, version) =>
			mediaUrlFx === undefined
				? Effect.fail(new Error("Lazy private media requires its document account."))
				: mediaUrlFx(path, version),
		downloadUrlFx: (path, version, etag) =>
			Effect.succeed({
				key: JSON.stringify([
					documentAccount,
					path,
					version,
					etag,
					"download",
				]),
				etag,
				useFx: <A, E, R>(
					consumeFx: (url: string) => Effect.Effect<A, E, R>,
				): Effect.Effect<A, unknown, R> =>
					Effect.gen(function* () {
						const prefix =
							documentAccount === undefined
								? undefined
								: readUserDataPrefixFn(documentAccount);
						if (prefix === undefined || !path.startsWith("studio/"))
							return yield* Effect.fail(
								new Error("Lazy private downloads require their document account."),
							);
						if (etag === undefined || etag.length === 0)
							return yield* Effect.fail(
								new Error("A private download requires its admitted object ETag."),
							);
						return yield* useFx(
							{
								action: "read",
								path,
							},
							(access) =>
								Effect.gen(function* () {
									if (access.prefix !== prefix)
										return yield* Effect.fail(
											new Error(
												"Private download changed the accepted account directory.",
											),
										);
									return yield* consumeFx(access.url);
								}),
							{
								retryRead: true,
							},
						);
					}),
			}),
	};
	return fileSystem;
});
