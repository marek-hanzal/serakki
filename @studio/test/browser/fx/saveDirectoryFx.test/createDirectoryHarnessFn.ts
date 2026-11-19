import { vi } from "vitest";

/** Native filesystem methods at the exact browser boundary, with real stream settlement. */
export const createDirectoryHarnessFn = () => {
	const state = {
		onCreateWritableFn: () => {},
		onWriteFn: (_file: string) => {},
		onCloseFn: (_file: string) => {},
		onRemoveFn: () => {},
		onAbortFn: () => {},
	};
	const events: string[] = [];
	const files = new Map<string, Uint8Array>();
	const children = new Map<string, FileSystemDirectoryHandle>();
	const removals = vi.fn(async (name: string) => {
		state.onRemoveFn();
		children.delete(name);
	});
	const createDirectoryFn = (
		name: string,
		path: string | undefined,
		entries = new Map<string, FileSystemDirectoryHandle>(),
	): FileSystemDirectoryHandle => {
		const handle = {
			name,
			getDirectoryHandle: async (child: string, options?: FileSystemGetDirectoryOptions) => {
				const existing = entries.get(child);
				if (existing !== undefined) return existing;
				if (!options?.create) throw new DOMException("Missing directory", "NotFoundError");
				let childPath = "";
				if (path !== undefined) childPath = path === "" ? child : `${path}/${child}`;
				const created = createDirectoryFn(child, childPath);
				entries.set(child, created);
				return created;
			},
			removeEntry: removals,
			getFileHandle: async (name: string) => ({
				createWritable: async () => {
					state.onCreateWritableFn();
					const file = path === "" ? name : `${path}/${name}`;
					const chunks: number[] = [];
					const stream = new WritableStream<Uint8Array>({
						write(chunk) {
							chunks.push(...chunk);
							state.onWriteFn(file);
						},
						close() {
							files.set(file, new Uint8Array(chunks));
							events.push(`close ${file}`);
							state.onCloseFn(file);
						},
						abort() {
							events.push(`abort ${file}`);
							state.onAbortFn();
						},
					});
					return Object.assign(stream, {
						write: async (data: FileSystemWriteChunkType) => {
							if (!(data instanceof Uint8Array))
								throw new Error("Expected save bytes");
							const writer = stream.getWriter();
							try {
								await writer.write(data);
							} finally {
								writer.releaseLock();
							}
						},
					});
				},
			}),
		};
		// biome-ignore lint/nursery/noUnsafeTypeAssertion: This headless port implements the writer's native handle methods; data moves and settles through actual Web Streams.
		return handle as unknown as FileSystemDirectoryHandle;
	};
	const directory = createDirectoryFn("selected", undefined, children);
	const previous = createDirectoryFn("existing-export", "");
	children.set(previous.name, previous);
	return {
		directory,
		state,
		events,
		files,
		children,
		removals,
		previous,
	};
};
