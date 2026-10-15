import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Clock, Effect, Exit, Fiber, Random, Result } from "effect";
import { z } from "zod";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { WebDeploymentError } from "../error/WebDeploymentError";
import { GamePackSchema } from "~/game-pack/schema/GamePackSchema";
import { encodeGameProjectFileStemFn } from "~/game-config-source/fn/encodeGameProjectFileStemFn";
import { PackChannelSchema } from "~/pack-catalog/schema/PackChannelSchema";
import type { WebDeploymentSchema } from "../schema/WebDeploymentSchema";

const targets = [
	"site",
	"my",
	"studio",
	"game",
	"public",
	"premium",
	"community",
] as const;
type Target = (typeof targets)[number];
const uploadConcurrency = 8;
const requestAttempts = 5;
const transientStatuses = new Set([
	408,
	429,
	500,
	502,
	503,
	504,
]);
const transportCodeSchema = z.enum([
	"ECONNRESET",
	"ECONNREFUSED",
	"ETIMEDOUT",
	"EAI_AGAIN",
	"ENOTFOUND",
	"ENETUNREACH",
	"EHOSTUNREACH",
	"EPIPE",
	"UND_ERR_CONNECT_TIMEOUT",
	"UND_ERR_HEADERS_TIMEOUT",
	"UND_ERR_BODY_TIMEOUT",
	"UND_ERR_SOCKET",
]);
const transportFailureSchema = z.object({
	name: z.string().optional(),
	code: z.unknown().optional(),
	cause: z.unknown().optional(),
});
const isChannelFn = (target: Target) =>
	[
		"premium",
		"public",
		"community",
	].includes(target);
const isDiscoveryFn = (target: Target, remote: string) =>
	isChannelFn(target) && (remote === "catalog.json" || remote.endsWith("/pack.json"));
const zoneSchema = z.object({
	Name: z.string(),
	Password: z.string().min(1),
	StorageHostname: z
		.string()
		.regex(/^(?:(?:uk|ny|la|sg|se|br|jh|syd|hk|cz|es|mi|wa|jp)\.)?storage\.bunnycdn\.com$/),
});
const listingSchema = z.array(
	z.object({
		ObjectName: z.string(),
		IsDirectory: z.boolean(),
		Length: z.number().int().nonnegative(),
		Checksum: z.string().nullable().optional(),
	}),
);
const receiptSchema = z.object({
	hash: z.string(),
});

interface File {
	readonly path: string;
	readonly remote: string;
	readonly size: number;
	readonly checksum: string;
}
interface Destination {
	readonly target: Target;
	readonly password: string;
	readonly baseUrl: string;
	readonly files: readonly File[];
	readonly missing: Set<string>;
	readonly obsolete: string[];
	uploaded: number;
	uploadedBytes: number;
}
interface Http {
	readonly requestFn: typeof fetch;
	readonly logFn: (message: string) => void;
}

// Feedback is scoped to the operation; a failed or interrupted phase cannot leave a timer alive.
const withProgressFx = <A, E, R>(
	description: string,
	operationFx: Effect.Effect<A, E, R>,
	logFn: (message: string) => void,
	readDetailFn: () => string = () => "",
) =>
	Effect.scoped(
		Effect.gen(function* () {
			const started = yield* Clock.currentTimeMillis;
			const reportProgressFx = (status: string) =>
				Effect.gen(function* () {
					const now = yield* Clock.currentTimeMillis;
					yield* Effect.sync(() => {
						const detail = readDetailFn();
						logFn(
							`${description}: ${status}${detail ? `; ${detail}` : ""} (${Math.floor((now - started) / 1_000)}s).`,
						);
					});
				});
			yield* reportProgressFx("starting");
			const pulse = yield* Effect.sleep("2 seconds").pipe(
				Effect.andThen(reportProgressFx("working")),
				Effect.forever,
				Effect.forkScoped,
			);
			return yield* operationFx.pipe(
				Effect.onExit((exit) =>
					Fiber.interrupt(pulse).pipe(
						Effect.andThen(reportProgressFx(Exit.isSuccess(exit) ? "done" : "stopped")),
					),
				),
			);
		}),
	);

const readLocalFx = (path: string) =>
	Effect.tryPromise({
		try: () => readFile(path, "utf8"),
		catch: () =>
			new WebDeploymentError({
				message: "Cannot read a local deployment artifact.",
			}),
	});

const hashFileFx = (path: string) =>
	Effect.tryPromise({
		try: async (signal) => {
			const stats = await lstat(path);
			if (!stats.isFile()) throw new Error("Not a file");
			const hash = createHash("sha256");
			let size = 0;
			for await (const chunk of createReadStream(path, {
				signal,
			})) {
				hash.update(chunk);
				size += chunk.length;
			}
			if (size !== stats.size) throw new Error("Changed artifact");
			return {
				size,
				checksum: hash.digest("hex").toUpperCase(),
			};
		},
		catch: () =>
			new WebDeploymentError({
				message: "Cannot hash a stable local deployment file.",
			}),
	});

const readTransportReasonFn = (cause: unknown) => {
	const failure = transportFailureSchema.safeParse(cause);
	if (!failure.success) return "network error";
	if (failure.data.name === "TimeoutError") return "timeout after 120s";
	const nested = transportFailureSchema.safeParse(failure.data.cause);
	const code = transportCodeSchema.safeParse(
		nested.success ? nested.data.code : failure.data.code,
	);
	return code.success ? code.data : "network error";
};

const retryDelayFn = (retryAfter: string | undefined, now: number) => {
	if (retryAfter === undefined) return 0;
	const seconds = Number(retryAfter);
	if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
	const date = Date.parse(retryAfter);
	return Number.isFinite(date) ? Math.max(0, date - now) : 0;
};

const withRetryFx = <A>(operationFx: Effect.Effect<A, WebDeploymentError>, http: Http) =>
	Effect.gen(function* () {
		for (let attempt = 1; ; attempt += 1) {
			const result = yield* Effect.result(operationFx);
			if (Result.isSuccess(result)) return result.success;
			const failure = result.failure;
			if (!failure.retryable) return yield* Effect.fail(failure);
			if (attempt === requestAttempts)
				return yield* Effect.fail(
					new WebDeploymentError({
						message: `${failure.message} Giving up after ${attempt} attempts.`,
					}),
				);
			const now = yield* Clock.currentTimeMillis;
			const jitter = yield* Random.next;
			const delay = Math.ceil(
				Math.max(
					1_000 * 2 ** (attempt - 1) * (0.75 + jitter * 0.5),
					retryDelayFn(failure.retryAfter, now),
				),
			);
			yield* Effect.sync(() =>
				http.logFn(
					`${failure.message} Retrying attempt ${attempt + 1}/${requestAttempts} in ${delay}ms.`,
				),
			);
			yield* Effect.sleep(delay);
		}
	});

const discardResponseFx = (response: Response) =>
	Effect.tryPromise(async () => {
		await response.body?.cancel();
	}).pipe(Effect.ignore);

// Streaming callers retry outside acquisition so every attempt owns a fresh body.
const fetchFx = (
	http: Http,
	url: string,
	init: RequestInit,
	description: string,
	acceptStatusFn: (status: number) => boolean = (status) => status >= 200 && status < 300,
) =>
	Effect.gen(function* () {
		const response = yield* Effect.tryPromise({
			try: (signal) =>
				http.requestFn(url, {
					...init,
					redirect: "error",
					signal: AbortSignal.any([
						signal,
						AbortSignal.timeout(120_000),
					]),
				}),
			catch: (cause) =>
				new WebDeploymentError({
					message: `${description} request failed (${readTransportReasonFn(cause)}).`,
					retryable: true,
				}),
		});
		if (acceptStatusFn(response.status)) return response;
		yield* discardResponseFx(response);
		return yield* Effect.fail(
			new WebDeploymentError({
				message: `${description} failed (HTTP ${response.status}).`,
				retryable: transientStatuses.has(response.status),
				retryAfter: response.headers.get("Retry-After") ?? undefined,
			}),
		);
	});

const requestFx = (
	http: Http,
	url: string,
	init: RequestInit,
	description: string,
	acceptStatusFn?: (status: number) => boolean,
) => withRetryFx(fetchFx(http, url, init, description, acceptStatusFn), http);

// Response headers end requestFx's wait. The body needs its own cancellation
// owner so another target's failure cannot leave a sibling transfer running.
const readJsonFx = (response: Response, description: string) =>
	Effect.acquireUseRelease(
		Effect.try({
			try: () => {
				if (response.body === null) throw new Error("Missing response body.");
				return response.body.getReader();
			},
			catch: () =>
				new WebDeploymentError({
					message: `${description} returned no readable JSON.`,
				}),
		}),
		(reader) =>
			Effect.tryPromise({
				try: async () => {
					const decoder = new TextDecoder();
					let text = "";
					while (true) {
						const chunk = await reader.read();
						if (chunk.done) break;
						text += decoder.decode(chunk.value, {
							stream: true,
						});
					}
					return text + decoder.decode();
				},
				catch: (cause) =>
					new WebDeploymentError({
						message: `${description} response failed (${readTransportReasonFn(cause)}).`,
						retryable: true,
					}),
			}).pipe(
				Effect.flatMap((text) =>
					Effect.try({
						try: (): unknown => JSON.parse(text),
						catch: () =>
							new WebDeploymentError({
								message: `${description} returned invalid JSON.`,
							}),
					}),
				),
			),
		(reader) => Effect.tryPromise(() => reader.cancel()).pipe(Effect.ignore),
	);

// Retry the complete response read; a successful header cannot admit a truncated listing.
const requestJsonFx = (
	http: Http,
	url: string,
	init: RequestInit,
	description: string,
	acceptNotFound = false,
) =>
	withRetryFx(
		Effect.gen(function* () {
			const response = yield* fetchFx(
				http,
				url,
				init,
				description,
				(status) => (status >= 200 && status < 300) || (acceptNotFound && status === 404),
			);
			if (response.status === 404) {
				yield* discardResponseFx(response);
				return [];
			}
			return yield* readJsonFx(response, description);
		}),
		http,
	);

const objectUrlFn = (destination: Destination, path: string) =>
	`${destination.baseUrl}${path.split("/").map(encodeURIComponent).join("/")}`;

// A failed batch settles every admitted upload before the publication boundary advances.
const settleBatchFx = <A>(effects: readonly Effect.Effect<A, WebDeploymentError>[]) =>
	Effect.gen(function* () {
		const exits = yield* Effect.all(effects.map(Effect.exit), {
			concurrency: uploadConcurrency,
		});
		for (const exit of exits)
			if (Exit.isFailure(exit)) return yield* Effect.failCause(exit.cause);
	});

const preflightTargetFx = (
	config: WebDeploymentSchema.Type,
	target: Target,
	logFn: (message: string) => void,
) =>
	Effect.gen(function* () {
		const storage = config.storage[target];
		if (storage.bucket !== `${config.prefix}-${config.environment}-${target}`)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Invalid ${target} storage destination.`,
				}),
			);
		const directory = join(config.outputDirectory, target);
		const manifest = yield* readLocalFx(`${directory}.files`);
		const paths = manifest.split("\0");
		if (paths.pop() !== "" || paths.length === 0 || new Set(paths).size !== paths.length)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Invalid ${target} file manifest.`,
				}),
			);
		const files: File[] = [];
		return yield* withProgressFx(
			`Hashing ${target}`,
			Effect.gen(function* () {
				for (const path of paths) {
					const within = relative(directory, path);
					if (
						!isAbsolute(path) ||
						within === "" ||
						within.startsWith(`..${sep}`) ||
						within === ".." ||
						isAbsolute(within)
					)
						return yield* Effect.fail(
							new WebDeploymentError({
								message: `Invalid ${target} file location.`,
							}),
						);
					const hash = yield* hashFileFx(path);
					files.push({
						path,
						remote: within.split(sep).join("/"),
						...hash,
					});
				}
				if (
					[
						"site",
						"my",
						"studio",
						"game",
					].includes(target) &&
					!files.some(({ remote }) => remote === "index.html")
				)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Missing ${target} HTML entrypoint.`,
						}),
					);
				if (
					[
						"my",
						"studio",
						"game",
					].includes(target) &&
					!files.some(({ remote }) => remote === "_shell.html")
				)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Missing ${target} SPA shell.`,
						}),
					);
				return files;
			}),
			logFn,
			() =>
				`${files.length}/${paths.length} files; ${formatByteSizeFn(files.reduce((sum, file) => sum + file.size, 0))} hashed`,
		);
	});

// One admitted remote directory determines both upload reuse and narrowly scoped
// cleanup. Transport errors never enter this plan as an apparently empty listing.
const compareDirectoryFn = (
	target: Target,
	directory: string,
	files: readonly File[],
	entries: z.infer<typeof listingSchema>,
) => {
	const prefix = directory ? `${directory}/` : "";
	const remoteFiles = new Map(
		entries.map((entry) => [
			entry.ObjectName,
			entry,
		]),
	);
	const missing: string[] = [];
	for (const file of files.filter(
		({ remote }) => dirname(remote).replace(/^\.$/, "") === directory,
	)) {
		const remote = remoteFiles.get(file.remote.slice(prefix.length));
		if (
			!remote ||
			remote.IsDirectory ||
			remote.Length !== file.size ||
			!remote.Checksum ||
			!/^[a-f0-9]{64}$/i.test(remote.Checksum) ||
			remote.Checksum.toUpperCase() !== file.checksum
		)
			missing.push(file.remote);
	}
	const obsolete: string[] = [];
	// Only a published project's current manifest grants ownership of its flat
	// hash namespace. Other projects, web bundles and arbitrary files stay intact.
	if (
		isChannelFn(target) &&
		directory.endsWith("/assets") &&
		files.some(({ remote }) => remote === `${directory.slice(0, -"assets".length)}pack.json`)
	) {
		const current = new Set(files.map(({ remote }) => remote));
		for (const entry of entries) {
			const remote = `${prefix}${entry.ObjectName}`;
			if (
				!entry.IsDirectory &&
				/^[a-f0-9]{64}\.(?:avif|ogg)$/.test(entry.ObjectName) &&
				!current.has(remote)
			)
				obsolete.push(remote);
		}
	}
	return {
		missing,
		obsolete,
	};
};

const resolveDestinationFx = (
	http: Http,
	config: WebDeploymentSchema.Type,
	apiKey: string,
	target: Target,
	files: readonly File[],
	logFn: (message: string) => void,
) =>
	Effect.gen(function* () {
		const directories = new Set(files.map(({ remote }) => dirname(remote).replace(/^\.$/, "")));
		// Empty inventories still own an assets directory that may need cleanup.
		if (isChannelFn(target))
			for (const file of files)
				if (file.remote.endsWith("/pack.json"))
					directories.add(`${file.remote.slice(0, -"pack.json".length)}assets`);
		let compared = 0;
		return yield* withProgressFx(
			`Comparing Bunny ${target}`,
			Effect.gen(function* () {
				const metadata = yield* requestJsonFx(
					http,
					`https://api.bunny.net/storagezone/${config.storage[target].id}`,
					{
						headers: {
							AccessKey: apiKey,
							Accept: "application/json",
						},
					},
					`Resolve ${target} storage`,
				);
				const zone = zoneSchema.safeParse(metadata);
				if (!zone.success || zone.data.Name !== config.storage[target].bucket)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Invalid ${target} storage metadata.`,
						}),
					);
				const destination: Destination = {
					target,
					files,
					password: zone.data.Password,
					baseUrl: `https://${zone.data.StorageHostname}/${encodeURIComponent(zone.data.Name)}/`,
					missing: new Set<string>(),
					obsolete: [],
					uploaded: 0,
					uploadedBytes: 0,
				};
				for (const directory of directories) {
					const prefix = directory ? `${directory}/` : "";
					const listing = yield* requestJsonFx(
						http,
						objectUrlFn(destination, prefix),
						{
							headers: {
								AccessKey: destination.password,
								Accept: "application/json",
							},
						},
						`List ${target} storage`,
						true,
					);
					const parsed = listingSchema.safeParse(listing);
					if (!parsed.success)
						return yield* Effect.fail(
							new WebDeploymentError({
								message: `Invalid ${target} storage listing.`,
							}),
						);
					const plan = compareDirectoryFn(target, directory, files, parsed.data);
					for (const remote of plan.missing) destination.missing.add(remote);
					destination.obsolete.push(...plan.obsolete);

					compared += 1;
				}
				return destination;
			}),
			logFn,
			() => `${compared}/${directories.size} directories compared`,
		);
	});

const uploadFileFx = (
	http: Http,
	destination: Destination,
	file: File,
	onChunkFn: (bytes: number) => void = () => {},
) =>
	withRetryFx(
		Effect.acquireUseRelease(
			Effect.sync(() => createReadStream(file.path)),
			(stream) =>
				Effect.gen(function* () {
					const chunks = stream[Symbol.asyncIterator]();
					const body = new ReadableStream<Uint8Array>({
						async pull(controller) {
							const next = await chunks.next();
							if (next.done) controller.close();
							else {
								controller.enqueue(next.value);
								onChunkFn(next.value.byteLength);
							}
						},
					});
					const init = {
						method: "PUT",
						headers: {
							AccessKey: destination.password,
							"Content-Type": "application/octet-stream",
							Checksum: file.checksum,
							"Content-Length": String(file.size),
						},
						body,
						duplex: "half",
					} satisfies RequestInit & {
						duplex: string;
					};
					const response = yield* fetchFx(
						http,
						objectUrlFn(destination, file.remote),
						init,
						`Upload ${destination.target} file ${file.remote}`,
						(status) => status === 201,
					);
					yield* discardResponseFx(response);
					destination.uploaded += 1;
					destination.uploadedBytes += file.size;
				}),
			(stream) =>
				Effect.sync(() => {
					stream.destroy();
				}),
		),
		http,
	);

const reportFx = (
	destinations: readonly Destination[],
	receiptPath: string,
	environment: string,
	planOnly: boolean,
	logFn: (message: string) => void,
) =>
	Effect.sync(() => {
		let uploadedBytes = 0;
		for (const destination of destinations) {
			const included = destination.files.filter(
				({ remote }) =>
					destination.target !== "public" ||
					!remote.startsWith("publication-receipts/") ||
					remote === receiptPath,
			);
			const pending = included.filter(({ remote }) => destination.missing.has(remote));
			const count = planOnly ? pending.length : destination.uploaded;
			const bytes = planOnly
				? pending.reduce((sum, { size }) => sum + size, 0)
				: destination.uploadedBytes;
			const totalBytes = included.reduce((sum, { size }) => sum + size, 0);
			uploadedBytes += bytes;
			logFn(
				`${destination.target}: ${planOnly ? "would upload" : "uploaded"} ${count} files / ${bytes} bytes; skipped ${included.length - count} files / ${totalBytes - bytes} bytes; ${planOnly ? "would remove" : "removed"} ${destination.obsolete.length} project assets.`,
			);
		}
		logFn(
			`${planOnly ? "Planned" : "Published"} ${environment}: ${planOnly ? "would upload" : "uploaded"} ${uploadedBytes} bytes.`,
		);
	});

export const publishWebFx = Effect.fn("publishWebFx")(function* ({
	config,
	apiKey,
	requestFn = fetch,
	logFn = console.info,
	planOnly = false,
}: publishWebFx.Props) {
	if (
		!isAbsolute(config.outputDirectory) ||
		resolve(config.outputDirectory) !== config.outputDirectory ||
		!isAbsolute(config.publicationFile)
	)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Deployment artifacts require absolute normalized paths.",
			}),
		);
	const http = {
		requestFn,
		logFn,
	};
	yield* Effect.sync(() =>
		logFn(
			`${planOnly ? "Planning" : "Publishing"} ${config.environment}: checking prepared files before contacting Bunny.`,
		),
	);
	const filesByTarget = new Map<Target, readonly File[]>();
	for (const target of targets)
		filesByTarget.set(target, yield* preflightTargetFx(config, target, logFn));
	for (const target of [
		"premium",
		"public",
		"community",
	] as const) {
		const file = filesByTarget.get(target)?.find(({ remote }) => remote === "catalog.json");
		if (file === undefined)
			return yield* Effect.fail(
				new WebDeploymentError({
					message: `Missing ${target} catalog.`,
				}),
			);
		const text = yield* readLocalFx(file.path);
		yield* Effect.try({
			try: () => {
				const catalog = PackChannelSchema.parse(JSON.parse(text));
				if (catalog.channel !== target)
					throw new Error("Catalog channel does not match its destination.");
			},
			catch: () =>
				new WebDeploymentError({
					message: `Invalid ${target} catalog.`,
				}),
		});
	}
	// Admit every manifest and its complete hashed body set before any cloud I/O;
	// cleanup can only follow a manifest whose references were verified locally.
	for (const target of targets.filter(isChannelFn)) {
		const files = filesByTarget.get(target) ?? [];
		for (const file of files.filter(({ remote }) => remote.endsWith("/pack.json"))) {
			const text = yield* readLocalFx(file.path);
			yield* Effect.try({
				try: () => {
					const pack = GamePackSchema.parse(JSON.parse(text));
					const prefix = file.remote.slice(0, -"pack.json".length);
					if (prefix.split("/").at(-2) !== encodeGameProjectFileStemFn(pack.projectId))
						throw new Error("Pack identity differs from its directory.");
					for (const resource of pack.resources) {
						const extension =
							resource.type === "music" || resource.type === "sfx" ? "ogg" : "avif";
						const body = files.find(
							({ remote }) =>
								remote === `${prefix}assets/${resource.version}.${extension}`,
						);
						if (
							body === undefined ||
							body.size !== resource.size ||
							body.checksum.toLowerCase() !== resource.version
						)
							throw new Error("Missing or changed pack asset.");
					}
				},
				catch: () =>
					new WebDeploymentError({
						message: `Invalid ${target} pack or assets: ${file.remote}.`,
					}),
			});
		}
	}
	const publication = yield* hashFileFx(config.publicationFile);
	const receiptPath = `publication-receipts/${publication.checksum.toLowerCase()}.json`;
	const receipt = filesByTarget.get("public")?.find(({ remote }) => remote === receiptPath);
	if (!receipt)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Missing publication receipt.",
			}),
		);
	const receiptText = yield* readLocalFx(receipt.path);
	const parsedReceipt = yield* Effect.try({
		try: () => receiptSchema.safeParse(JSON.parse(receiptText)),
		catch: () =>
			new WebDeploymentError({
				message: "Invalid publication receipt.",
			}),
	});
	if (!parsedReceipt.success || parsedReceipt.data.hash !== publication.checksum.toLowerCase())
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Publication receipt does not match the build.",
			}),
		);
	// Zones own serial directory reads. Only this outer limit admits comparisons,
	// so target and directory concurrency cannot multiply into an unbounded burst.
	const destinations = yield* Effect.forEach(
		targets,
		(target) =>
			resolveDestinationFx(
				http,
				config,
				apiKey,
				target,
				filesByTarget.get(target) ?? [],
				logFn,
			),
		{
			concurrency: 4,
		},
	);
	yield* reportFx(destinations, receiptPath, config.environment, true, logFn);
	if (planOnly) return;
	for (const destination of destinations) {
		const assets = destination.files.filter(
			({ remote }) =>
				!remote.endsWith(".html") &&
				!isDiscoveryFn(destination.target, remote) &&
				!(destination.target === "public" && remote.startsWith("publication-receipts/")) &&
				destination.missing.has(remote),
		);
		const before = destination.uploaded;
		const totalBytes = assets.reduce((sum, file) => sum + file.size, 0);
		let streamedBytes = 0;
		yield* withProgressFx(
			`Uploading ${destination.target} assets`,
			Effect.gen(function* () {
				for (let index = 0; index < assets.length; index += uploadConcurrency)
					yield* settleBatchFx(
						assets.slice(index, index + uploadConcurrency).map((file) =>
							uploadFileFx(http, destination, file, (bytes) => {
								streamedBytes += bytes;
							}),
						),
					);
			}),
			logFn,
			() =>
				`${destination.uploaded - before}/${assets.length} files confirmed; ${formatByteSizeFn(streamedBytes)}/${formatByteSizeFn(totalBytes)} streamed (including retry traffic)`,
		);
	}
	const publicChannel = destinations.find(({ target }) => target === "public");
	if (!publicChannel)
		return yield* Effect.fail(
			new WebDeploymentError({
				message: "Missing public pack storage destination.",
			}),
		);
	// Only completely settled assets admit this preflight-validated receipt to the API.
	yield* withProgressFx(
		"Publishing readiness receipt",
		publicChannel.missing.has(receipt.remote)
			? uploadFileFx(http, publicChannel, receipt)
			: Effect.void,
		logFn,
	);
	// Current manifests become visible only after every referenced body and cover settles.
	for (const destination of destinations) {
		const current = destination.files.filter(
			({ remote }) =>
				isDiscoveryFn(destination.target, remote) && destination.missing.has(remote),
		);
		if (current.length === 0) continue;
		yield* withProgressFx(
			`Publishing ${destination.target} discovery`,
			Effect.gen(function* () {
				for (const file of current) yield* uploadFileFx(http, destination, file);
			}),
			logFn,
		);
	}

	for (const destination of destinations) {
		if (
			![
				"site",
				"my",
				"studio",
				"game",
			].includes(destination.target)
		)
			continue;
		const html = destination.files.filter(
			({ remote }) => remote.endsWith(".html") && destination.missing.has(remote),
		);
		const before = destination.uploaded;
		yield* withProgressFx(
			`Publishing ${destination.target} HTML`,
			Effect.gen(function* () {
				for (const file of html) yield* uploadFileFx(http, destination, file);
			}),
			logFn,
			() => `${destination.uploaded - before}/${html.length} files confirmed`,
		);
	}
	for (const destination of destinations) {
		// Retry invalidation even when bytes already match after an interrupted deploy.
		// Channel purges name mutable documents only, preserving all hashed media cache.
		const urls = isChannelFn(destination.target)
			? destination.files
					.filter(({ remote }) => isDiscoveryFn(destination.target, remote))
					.map(
						({ remote }) =>
							`https://api.bunny.net/purge?${new URLSearchParams({
								url: `${config.storage[destination.target].cdn}/${remote.split("/").map(encodeURIComponent).join("/")}`,
								async: "false",
							})}`,
					)
			: [
					`https://api.bunny.net/pullzone/${config.storage[destination.target].pullzone}/purgeCache`,
				];
		yield* withProgressFx(
			`Purging ${destination.target} CDN metadata`,
			Effect.gen(function* () {
				for (const url of urls) {
					const purge = yield* requestFx(
						http,
						url,
						{
							method: "POST",
							headers: {
								AccessKey: apiKey,
							},
						},
						`Purge ${destination.target} cache`,
					);
					yield* discardResponseFx(purge);
				}
			}),
			logFn,
		);
	}
	// The new documents are visible before old project bodies are removed. Older
	// clients may need a refresh; archives and retention windows are deliberately absent.
	for (const destination of destinations) {
		if (destination.obsolete.length === 0) continue;
		let removed = 0;
		yield* withProgressFx(
			`Cleaning ${destination.target} project assets`,
			Effect.gen(function* () {
				for (const remote of destination.obsolete) {
					const response = yield* requestFx(
						http,
						objectUrlFn(destination, remote),
						{
							method: "DELETE",
							headers: {
								AccessKey: destination.password,
							},
						},
						`Delete ${destination.target} obsolete asset`,
						(status) => (status >= 200 && status < 300) || status === 404,
					);
					yield* discardResponseFx(response);
					removed += 1;
				}
			}),
			logFn,
			() => `${removed}/${destination.obsolete.length} files removed`,
		);
	}

	yield* reportFx(destinations, receiptPath, config.environment, false, logFn);
});

export namespace publishWebFx {
	export interface Props {
		readonly config: WebDeploymentSchema.Type;
		readonly apiKey: string;
		readonly requestFn?: typeof fetch;
		readonly logFn?: (message: string) => void;
		readonly planOnly?: boolean;
	}
}
