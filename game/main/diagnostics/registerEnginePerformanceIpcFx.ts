import { app, ipcMain, type IpcMainEvent, type MessagePortMain } from "electron";
import { Effect } from "effect";
import { appendFile, rename, stat } from "node:fs/promises";
import { join } from "node:path";
import { isMatching } from "ts-pattern";
import { createFilesystemWriteFx } from "~/filesystem-write/fx/createFilesystemWriteFx";
import { EnginePerformanceWindowSchema } from "~/game-performance/schema/EnginePerformanceWindowSchema";
import { SerakkiElectronApi } from "../../contract/SerakkiElectronApi";
import type { TrustedRenderer } from "../security/TrustedRenderer";

const pollIntervalMs = 10_000;
const maxPorts = 8;
const maxFileBytes = 1_048_576;
const missingFile = {
	code: "ENOENT",
} as const;

/** One pull per live port at a time. Disk delays can only defer subsequent diagnostic pulls. */
export const registerEnginePerformanceIpcFx = Effect.fn("registerEnginePerformanceIpcFx")(
	function* (directory: string, trustedRenderer: TrustedRenderer) {
		const channel = SerakkiElectronApi.channels.enginePerformanceConnect;
		const file = join(directory, "engine-performance.jsonl");
		const lock = join(directory, ".engine-performance.lock");
		const filesystemWrite = yield* createFilesystemWriteFx();
		const runPromiseFn = Effect.runPromiseWith(yield* Effect.context());
		const appVersion = app.getVersion();
		const ports = new Map<MessagePortMain, "ready" | "requested" | "writing">();
		let writes = Promise.resolve();
		let pendingWrites = 0;

		const appendLineFx = (line: string, bytes: number) =>
			filesystemWrite.withLockFx(
				lock,
				Effect.tryPromise(async () => {
					const size = await stat(file).then(
						(stats) => stats.size,
						(cause: unknown) => {
							if (isMatching(missingFile, cause)) return 0;
							throw cause;
						},
					);
					if (size + bytes > maxFileBytes) {
						await rename(`${file}.1`, `${file}.2`).catch((cause: unknown) => {
							if (!isMatching(missingFile, cause)) throw cause;
						});
						await rename(file, `${file}.1`);
					}
					await appendFile(file, line);
				}).pipe(Effect.uninterruptible),
			);
		const pollFn = () => {
			for (const [port, status] of ports) {
				if (status !== "ready") continue;
				ports.set(port, "requested");
				try {
					port.postMessage(null);
				} catch {
					ports.delete(port);
					port.close();
				}
			}
		};
		const connectFn = (event: IpcMainEvent) => {
			const [port] = event.ports;
			if (
				event.ports.length !== 1 ||
				ports.size >= maxPorts ||
				!trustedRenderer.isTrustedIpcSenderFn(event)
			) {
				for (const rejected of event.ports) rejected.close();
				return;
			}
			ports.set(port, "ready");
			port.once("close", () => ports.delete(port));
			port.on("message", ({ data }: { readonly data: unknown }) => {
				if (ports.get(port) !== "requested") return;
				ports.set(port, "ready");
				if (data === null || pendingWrites >= maxPorts) return;
				const window = EnginePerformanceWindowSchema.safeParse(data);
				if (!window.success) return;
				const line =
					JSON.stringify({
						version: 1,
						recordedAt: new Date().toISOString(),
						appVersion,
						platform: process.platform,
						arch: process.arch,
						...window.data,
					}) + "\n";
				const bytes = Buffer.byteLength(line);
				if (bytes > maxFileBytes) return;
				ports.set(port, "writing");
				pendingWrites++;
				writes = writes
					.then(() => runPromiseFn(appendLineFx(line, bytes)))
					.catch(() => {
						// A full, moved or inaccessible log directory cannot block gameplay.
					})
					.finally(() => {
						pendingWrites--;
						if (ports.has(port)) ports.set(port, "ready");
					});
			});
			port.start();
		};
		yield* Effect.acquireRelease(
			Effect.sync(() => {
				ipcMain.on(channel, connectFn);
				return setInterval(pollFn, pollIntervalMs);
			}),
			(timer) =>
				Effect.sync(() => {
					clearInterval(timer);
					ipcMain.removeListener(channel, connectFn);
					for (const port of ports.keys()) port.close();
					ports.clear();
				}),
		);
	},
);
