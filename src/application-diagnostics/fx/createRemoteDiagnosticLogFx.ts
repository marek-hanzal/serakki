import { Effect } from "effect";
import { match } from "ts-pattern";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import type { DiagnosticBatchSchema } from "~/application-diagnostics/schema/DiagnosticBatchSchema";
import { createDiagnosticLogWriterFx } from "~/application-diagnostics/fx/createDiagnosticLogWriterFx";
import {
	DiagnosticLogFiles,
	DiagnosticLogMaxBytes,
	DiagnosticLogMaxArchives,
} from "~shared/DiagnosticLogMetadata";
import { SerakkiAppVersion } from "~shared/SerakkiAppMetadata";

interface FileBuffer {
	readonly parts: Uint8Array[];
	size: number;
}

/** SDK logger configuration never survives into asynchronous storage I/O. */
const renderBatchFx = Effect.fn("renderDiagnosticBatchFx")(function* (
	batch: DiagnosticBatchSchema.Type,
) {
	const encoder = new TextEncoder();
	const entries: {
		name: string;
		bytes: Uint8Array;
		replace?: boolean;
	}[] = [];
	const opened: string[] = [];
	const writer = yield* createDiagnosticLogWriterFx({
		runtimeIdentity: `Serakki v${SerakkiAppVersion} · hosted · browser`,
		createSinkFn: (name, formatter) => {
			opened.push(name);
			return (record) => {
				entries.push({
					name,
					bytes: encoder.encode(formatter(record)),
				});
			};
		},
		writeLastGameFn: (contents) =>
			entries.push({
				name: DiagnosticLogFiles.lastGame,
				bytes: encoder.encode(contents),
				replace: true,
			}),
	});
	yield* Effect.forEach(
		batch.records,
		(entry) =>
			entry.type === "application"
				? writer.writeApplicationFx(entry.record)
				: writer.writeFx(entry.record),
		{
			concurrency: 1,
			discard: true,
		},
	).pipe(Effect.ensuring(writer.closeFx.pipe(Effect.catch(() => Effect.void))));
	return {
		entries,
		opened,
	};
});

/** Native file formats and rotation are retained; each cloud flush appends to freshly read account files. */
export const createRemoteDiagnosticLogFx = Effect.fn("createRemoteDiagnosticLogFx")(function* (
	fileSystem: RemoteFileSystem,
) {
	let initialized = false;
	const writeBatchFx = Effect.fn("writeRemoteDiagnosticBatchFx")(function* (
		batch: DiagnosticBatchSchema.Type,
	) {
		const { entries, opened } = yield* renderBatchFx(batch);
		const pathFn = (name: string) => `${DiagnosticLogFiles.directory}/${name}`;
		const readNames = initialized
			? [
					...new Set(
						entries.filter((entry) => !entry.replace).map((entry) => entry.name),
					),
				]
			: opened;
		const current = yield* fileSystem.readFilesFx(readNames.map(pathFn));
		const loaded = new Map<string, FileBuffer | null>();
		const changed = new Map<string, FileBuffer>();
		const removed = new Set<string>();
		for (const name of readNames) {
			const bytes = current.get(pathFn(name));
			const file = {
				parts:
					bytes == null
						? []
						: [
								bytes,
							],
				size: bytes?.byteLength ?? 0,
			};
			loaded.set(name, file);
			if (bytes == null) changed.set(name, file);
		}
		const readFx = (name: string) =>
			Effect.gen(function* () {
				if (loaded.has(name)) return loaded.get(name) ?? null;
				const bytes = yield* fileSystem.readFx(pathFn(name));
				const value =
					bytes === null
						? null
						: {
								parts: [
									bytes,
								],
								size: bytes.byteLength,
							};
				loaded.set(name, value);
				return value;
			});
		for (const entry of entries) {
			if (entry.replace) {
				changed.set(entry.name, {
					parts: [
						entry.bytes,
					],
					size: entry.bytes.byteLength,
				});
				continue;
			}
			let file = yield* readFx(entry.name);
			if (file === null)
				file = {
					parts: [],
					size: 0,
				};
			if (file.size + entry.bytes.byteLength > DiagnosticLogMaxBytes) {
				for (let index = DiagnosticLogMaxArchives; index >= 1; index--) {
					const source = index === 1 ? entry.name : `${entry.name}.${index - 1}`;
					const previous = index === 1 ? file : yield* readFx(source);
					if (previous !== null) {
						const name = `${entry.name}.${index}`;
						loaded.set(name, previous);
						changed.set(name, previous);
						loaded.set(source, null);
						changed.delete(source);
						removed.add(source);
						removed.delete(name);
					}
				}
				file = {
					parts: [],
					size: 0,
				};
			}
			file.parts.push(entry.bytes);
			file.size += entry.bytes.byteLength;
			loaded.set(entry.name, file);
			changed.set(entry.name, file);
			removed.delete(entry.name);
		}
		yield* fileSystem.writeFilesFx(
			[
				...changed,
			].map(([name, file]) => {
				const bytes = new Uint8Array(file.size);
				let offset = 0;
				for (const part of file.parts) {
					bytes.set(part, offset);
					offset += part.byteLength;
				}
				return {
					path: pathFn(name),
					bytes,
					contentType: match(name)
						.when(
							(value) => value.endsWith(".json"),
							() => "application/json",
						)
						.when(
							(value) => value.startsWith(DiagnosticLogFiles.session),
							() => "application/x-ndjson",
						)
						.otherwise(() => "text/markdown"),
				};
			}),
		);
		if (removed.size > 0)
			yield* fileSystem.removeFilesFx(
				[
					...removed,
				].map(pathFn),
			);
		initialized = true;
	});
	return {
		writeBatchFx,
	};
});
