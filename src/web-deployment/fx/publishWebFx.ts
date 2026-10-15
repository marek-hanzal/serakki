import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { Clock, Effect, Exit, Fiber } from "effect";
import { z } from "zod";
import { formatByteSizeFn } from "~/ui/fn/formatByteSizeFn";
import { WebDeploymentError } from "../error/WebDeploymentError";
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
const isDiscoveryFn = (target: Target, remote: string) =>
	(remote === "catalog.json" || /^[^/]+\/pack\.json$/.test(remote)) &&
	[
		"premium",
		"public",
		"community",
	].includes(target);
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
	uploaded: number;
	uploadedBytes: number;
}
interface Http {
	readonly requestFn: typeof fetch;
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

const requestFx = (http: Http, url: string, init: RequestInit, description: string) =>
	Effect.tryPromise({
		try: (signal) =>
			http.requestFn(url, {
				...init,
				redirect: "error",
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(120_000),
				]),
			}),
		catch: () =>
			new WebDeploymentError({
				message: `${description} request failed.`,
			}),
	});

const readJsonFx = (response: Response, description: string) =>
	Effect.tryPromise({
		try: (): Promise<unknown> => response.json(),
		catch: () =>
			new WebDeploymentError({
				message: `${description} returned invalid JSON.`,
			}),
	});

const objectUrlFn = (destination: Destination, path: string) =>
	`${destination.baseUrl}${path.split("/").map(encodeURIComponent).join("/")}`;

// A failed batch settles every admitted upload before the publication boundary advances.
const settleBatchFx = <A>(effects: readonly Effect.Effect<A, WebDeploymentError>[]) =>
	Effect.gen(function* () {
		const exits = yield* Effect.all(effects.map(Effect.exit), {
			concurrency: 4,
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
				return files;
			}),
			logFn,
			() =>
				`${files.length}/${paths.length} files; ${formatByteSizeFn(files.reduce((sum, file) => sum + file.size, 0))} hashed`,
		);
	});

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
		let compared = 0;
		return yield* withProgressFx(
			`Comparing Bunny ${target}`,
			Effect.gen(function* () {
				const response = yield* requestFx(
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
				if (!response.ok)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Resolve ${target} storage failed (HTTP ${response.status}).`,
						}),
					);
				const zone = zoneSchema.safeParse(
					yield* readJsonFx(response, `Resolve ${target} storage`),
				);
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
					uploaded: 0,
					uploadedBytes: 0,
				};
				for (const directory of directories) {
					const prefix = directory ? `${directory}/` : "";
					const listing = yield* requestFx(
						http,
						objectUrlFn(destination, prefix),
						{
							headers: {
								AccessKey: destination.password,
								Accept: "application/json",
							},
						},
						`List ${target} storage`,
					);
					if (!listing.ok && listing.status !== 404)
						return yield* Effect.fail(
							new WebDeploymentError({
								message: `List ${target} storage failed (HTTP ${listing.status}).`,
							}),
						);
					const parsed = listingSchema.safeParse(
						listing.status === 404
							? []
							: yield* readJsonFx(listing, `List ${target} storage`),
					);
					if (!parsed.success)
						return yield* Effect.fail(
							new WebDeploymentError({
								message: `Invalid ${target} storage listing.`,
							}),
						);
					const remoteFiles = new Map(
						parsed.data.map((entry) => [
							entry.ObjectName,
							entry,
						]),
					);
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
							destination.missing.add(file.remote);
					}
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
				const response = yield* requestFx(
					http,
					objectUrlFn(destination, file.remote),
					init,
					`Upload ${destination.target} file`,
				);
				if (response.status !== 201)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Upload ${destination.target} file failed (HTTP ${response.status}).`,
						}),
					);
				destination.uploaded += 1;
				destination.uploadedBytes += file.size;
			}),
		(stream) =>
			Effect.sync(() => {
				stream.destroy();
			}),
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
				`${destination.target}: ${planOnly ? "would upload" : "uploaded"} ${count} files / ${bytes} bytes; skipped ${included.length - count} files / ${totalBytes - bytes} bytes.`,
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
	for (const target of [
		"premium",
		"public",
		"community",
	] as const) {
		const files = filesByTarget.get(target) ?? [];
		for (const file of files.filter(({ remote }) => /^[^/]+\/pack\.json$/.test(remote))) {
			const release = `${file.remote.slice(0, -"pack.json".length)}releases/${file.checksum.toLowerCase()}/pack.json`;
			if (
				!files.some(
					(candidate) =>
						candidate.remote === release && candidate.checksum === file.checksum,
				)
			)
				return yield* Effect.fail(
					new WebDeploymentError({
						message: `Missing immutable release for ${target} current pack.`,
					}),
				);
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
	const destinations: Destination[] = [];
	for (const target of targets)
		destinations.push(
			yield* resolveDestinationFx(
				http,
				config,
				apiKey,
				target,
				filesByTarget.get(target) ?? [],
				logFn,
			),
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
				for (let index = 0; index < assets.length; index += 4)
					yield* settleBatchFx(
						assets.slice(index, index + 4).map((file) =>
							uploadFileFx(http, destination, file, (bytes) => {
								streamedBytes += bytes;
							}),
						),
					);
			}),
			logFn,
			() =>
				`${destination.uploaded - before}/${assets.length} files confirmed; ${formatByteSizeFn(streamedBytes)}/${formatByteSizeFn(totalBytes)} streamed`,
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
	// Mutable discovery pointers become visible only after every referenced release and cover settles.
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
		// Retrying an interrupted deploy must also recover a purge after already-uploaded bytes.
		yield* withProgressFx(
			`Purging ${destination.target} CDN cache`,
			Effect.gen(function* () {
				const purge = yield* requestFx(
					http,
					`https://api.bunny.net/pullzone/${config.storage[destination.target].pullzone}/purgeCache`,
					{
						method: "POST",
						headers: {
							AccessKey: apiKey,
						},
					},
					`Purge ${destination.target} cache`,
				);
				if (!purge.ok)
					return yield* Effect.fail(
						new WebDeploymentError({
							message: `Purge ${destination.target} cache failed (HTTP ${purge.status}).`,
						}),
					);
			}),
			logFn,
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
