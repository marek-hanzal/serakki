import { sha256 } from "@noble/hashes/sha2.js";
import { bytesToHex } from "@noble/hashes/utils.js";
import { Effect, Fiber, Random, type Scope } from "effect";
import { useMediaUrlFx } from "~/resource-delivery/fx/useMediaUrlFx";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

export namespace saveDirectoryFx {
	export interface File {
		readonly path: string;
		readonly size: number;
		readonly url: MediaUrl;
		readonly hash?: string;
	}
	export interface SavedFile {
		readonly path: string;
		readonly size: number;
		readonly hash: string;
	}
	export interface Progress {
		readonly completed: number;
		readonly total: number;
		readonly file?: string;
	}
	export interface Result {
		readonly directory: string;
		readonly files: number;
	}
	export interface Plan {
		readonly files: readonly File[];
		readonly manifest: {
			readonly path: string;
			readonly contentFn: (files: readonly SavedFile[]) => Uint8Array;
		};
		readonly assertCurrentFx: Effect.Effect<void, unknown, never>;
	}
	export interface Props {
		readonly directory: FileSystemDirectoryHandle;
		readonly prefix: string;
		readonly prepareFx: Effect.Effect<Plan, unknown, Scope.Scope>;
		readonly signal: AbortSignal;
		readonly onProgressFn: (progress: Progress) => void;
		readonly fetchFn?: typeof fetch;
	}
}

const openFileFx = (directory: FileSystemDirectoryHandle, path: string) =>
	Effect.tryPromise({
		try: async () => {
			const parts = path.split("/");
			if (
				parts.some(
					(part) => part === "" || part === "." || part === ".." || /[\\\0]/.test(part),
				)
			)
				throw new Error(`Invalid destination path ${path}.`);
			const name = parts.pop();
			if (name === undefined) throw new Error(`Invalid destination path ${path}.`);
			let target = directory;
			for (const part of parts)
				target = await target.getDirectoryHandle(part, {
					create: true,
				});
			return target.getFileHandle(name, {
				create: true,
			});
		},
		catch: (cause) => cause,
	});

/** Retains the fetched body through writer admission and hashes each streamed chunk once. */
const writeMediaFx = (props: {
	readonly response: Response;
	readonly handle: FileSystemFileHandle;
	readonly file: saveDirectoryFx.File;
	readonly signal: AbortSignal;
}) =>
	Effect.tryPromise({
		try: async (): Promise<saveDirectoryFx.SavedFile> => {
			const { response, handle, file, signal } = props;
			const hash = sha256.create();
			let piping = false;
			try {
				if (!response.ok || response.body === null)
					throw new Error(`Could not download ${file.path} (HTTP ${response.status}).`);
				const writable = await handle.createWritable();
				let size = 0;
				try {
					piping = true;
					await response.body
						.pipeThrough(
							new TransformStream<Uint8Array, Uint8Array>({
								transform(chunk, controller) {
									size += chunk.byteLength;
									if (size > file.size)
										throw new Error(`Resource ${file.path} changed size.`);
									hash.update(chunk);
									controller.enqueue(chunk);
								},
							}),
						)
						.pipeTo(writable, {
							signal,
							preventClose: true,
							preventAbort: true,
						});
					if (size !== file.size) throw new Error(`Resource ${file.path} is incomplete.`);
					const actualHash = bytesToHex(hash.digest());
					if (file.hash !== undefined && actualHash !== file.hash)
						throw new Error(`Resource ${file.path} changed content.`);
					signal.throwIfAborted();
					await writable.close();
					return {
						path: file.path,
						size,
						hash: actualHash,
					};
				} catch (cause) {
					try {
						await writable.abort();
					} catch (cleanup) {
						throw new AggregateError(
							[
								cause,
								cleanup,
							],
							`Could not abort ${file.path}.`,
						);
					}
					throw cause;
				}
			} finally {
				hash.destroy();
				// pipeTo owns source cancellation after piping starts and joins it before returning.
				if (!piping) await response.body?.cancel();
			}
		},
		catch: (cause) => cause,
	});

const writeDirectoryFx = Effect.fn("writeDirectoryFx")(function* ({
	directory,
	prefix,
	prepareFx,
	signal,
	onProgressFn,
	fetchFn = fetch,
}: saveDirectoryFx.Props) {
	yield* Effect.sync(() =>
		onProgressFn({
			completed: 0,
			total: 0,
		}),
	);
	const { files, manifest, assertCurrentFx } = yield* prepareFx;
	yield* assertCurrentFx;
	const suffix = Math.abs(yield* Random.nextInt).toString(36);
	const name = `${prefix}-${suffix}`;
	let committed = false;
	const target = yield* Effect.acquireRelease(
		Effect.tryPromise({
			try: async () => {
				signal.throwIfAborted();
				try {
					await directory.getDirectoryHandle(name);
				} catch (cause) {
					if (cause instanceof DOMException && cause.name === "NotFoundError")
						return directory.getDirectoryHandle(name, {
							create: true,
						});
					throw cause;
				}
				throw new Error("The destination folder already exists. Try again.");
			},
			catch: (cause) => cause,
		}),
		() =>
			committed
				? Effect.void
				: Effect.tryPromise({
						try: () =>
							directory.removeEntry(name, {
								recursive: true,
							}),
						catch: (cause) => cause,
					}).pipe(Effect.orDie),
	);
	const total = files.length + 1;
	const saved: saveDirectoryFx.SavedFile[] = [];
	for (const file of files) {
		yield* Effect.try({
			try: () => signal.throwIfAborted(),
			catch: (cause) => cause,
		});
		yield* Effect.sync(() =>
			onProgressFn({
				completed: saved.length,
				total,
				file: file.path,
			}),
		);
		const handle = yield* openFileFx(target, file.path).pipe(Effect.uninterruptible);
		const completed = yield* useMediaUrlFx(file.url, (location) =>
			Effect.gen(function* () {
				const response = yield* Effect.tryPromise({
					try: () => {
						signal.throwIfAborted();
						const etag = typeof file.url === "string" ? undefined : file.url.etag;
						return fetchFn(location, {
							credentials: "same-origin",
							cache: "no-store",
							signal,
							...(etag === undefined
								? {}
								: {
										headers: {
											"If-Match": etag,
										},
									}),
						});
					},
					catch: (cause) => cause,
				});
				return yield* writeMediaFx({
					response,
					handle,
					file,
					signal,
				});
			}).pipe(Effect.uninterruptible),
		);
		saved.push(completed);
		yield* Effect.sync(() =>
			onProgressFn({
				completed: saved.length,
				total,
				file: file.path,
			}),
		);
	}
	yield* assertCurrentFx;
	const bytes = yield* Effect.try({
		try: () => manifest.contentFn(saved),
		catch: (cause) => cause,
	});
	const handle = yield* openFileFx(target, manifest.path).pipe(Effect.uninterruptible);
	yield* Effect.tryPromise({
		try: async () => {
			const writable = await handle.createWritable();
			try {
				signal.throwIfAborted();
				await writable.write(Uint8Array.from(bytes));
				signal.throwIfAborted();
				await writable.close();
			} catch (cause) {
				try {
					await writable.abort();
				} catch (cleanup) {
					throw new AggregateError(
						[
							cause,
							cleanup,
						],
						`Could not abort ${manifest.path}.`,
					);
				}
				throw cause;
			}
		},
		catch: (cause) => cause,
	}).pipe(Effect.uninterruptible);
	yield* assertCurrentFx;
	yield* Effect.try({
		try: () => {
			signal.throwIfAborted();
			committed = true;
			onProgressFn({
				completed: total,
				total,
				file: manifest.path,
			});
		},
		catch: (cause) => cause,
	});
	return {
		directory: name,
		files: total,
	} satisfies saveDirectoryFx.Result;
});

/** One fresh directory owns every stream; interruption joins its actual Exit, including cleanup failures. */
export const saveDirectoryFx = Effect.fn("saveDirectoryFx")((props: saveDirectoryFx.Props) =>
	Effect.scoped(
		Effect.gen(function* () {
			const fiber = yield* Effect.forkScoped(writeDirectoryFx(props));
			yield* Effect.acquireRelease(
				Effect.sync(() => {
					const abortFn = () => fiber.interruptUnsafe();
					if (props.signal.aborted) abortFn();
					else
						props.signal.addEventListener("abort", abortFn, {
							once: true,
						});
					return abortFn;
				}),
				(abortFn) => Effect.sync(() => props.signal.removeEventListener("abort", abortFn)),
			);
			return yield* Fiber.join(fiber);
		}),
	),
);
