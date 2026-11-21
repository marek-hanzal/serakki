// long-file: 269 lines; one WASM instance lifetime: imports, memory views, the request ABI and terminal close.
import { Clock, Console, Effect } from "effect";
import { EngineErrorCode } from "~/engine-worker/constant/EngineErrorCode";
import { readEngineErrorCodeFn } from "~/engine-worker/fn/readEngineErrorCodeFn";
import { decodeEngineMessageFn } from "~/engine-worker/fn/decodeEngineMessageFn";
import { encodeEngineMessageFn } from "~/engine-worker/fn/encodeEngineMessageFn";
import { EngineErrorSchema } from "~/engine-worker/schema/EngineErrorSchema";
import type { EngineBinding } from "~/engine-worker/type/EngineBinding";
import type { GameEngine } from "~/engine-worker/type/GameEngine";

/** Compile once; each synchronous constructor owns an independent C++ world and linear memory. */
export const createWasmGameEngineFx = Effect.fn("createWasmGameEngineFx")(function* (
	bytes: Uint8Array,
) {
	const clock = yield* Clock.Clock;
	const console = yield* Console.Console;
	const module = yield* Effect.tryPromise(() => {
		if (!(bytes.buffer instanceof ArrayBuffer))
			throw new Error("Engine image requires ordinary bytes.");
		return WebAssembly.compile(
			new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength),
		);
	});
	for (const entry of WebAssembly.Module.imports(module)) {
		if (
			entry.module !== "wasi_snapshot_preview1" ||
			entry.kind !== "function" ||
			![
				"environ_get",
				"environ_sizes_get",
				"clock_time_get",
				"fd_close",
				"fd_seek",
				"fd_write",
				"proc_exit",
			].includes(entry.name)
		)
			return yield* Effect.fail(new Error("Unsupported engine host import."));
	}
	const binding: EngineBinding = {
		host: "wasm",
		wireFormat: "serakki-binary-3",
		encodeFn: (value) => {
			const result = encodeEngineMessageFn(value);
			if (!result.ok) throw new Error(result.diagnostic);
			return result.value;
		},
		decodeFn: (input) => {
			const result = decodeEngineMessageFn(input);
			if (!result.ok) throw new Error(result.diagnostic);
			return result.value;
		},
		createFn: (input): GameEngine => {
			let memory: WebAssembly.Memory | undefined;
			let closed = false;
			let stdoutOpen = true;
			let stderrOpen = true;
			const failureFn = (code: number) =>
				Object.defineProperty(new Error(""), "code", {
					value: code,
				});
			const spanFn = (pointer: number, length: number) => {
				if (!Number.isInteger(length) || length < 0 || length > 0xffff_ffff)
					throw failureFn(EngineErrorCode.NativeEngineFailure);
				const start = pointer >>> 0;
				const size = length >>> 0;
				if (memory === undefined) throw failureFn(EngineErrorCode.NativeEngineFailure);
				const buffer = memory.buffer;
				if (start > buffer.byteLength || size > buffer.byteLength - start)
					throw failureFn(EngineErrorCode.NativeEngineFailure);
				return new Uint8Array(buffer, start, size);
			};
			const instance = new WebAssembly.Instance(module, {
				wasi_snapshot_preview1: {
					environ_get: () => 0,
					environ_sizes_get: (count: number, size: number) => {
						for (const pointer of [
							count,
							size,
						]) {
							const output = spanFn(pointer, 4);
							new DataView(
								output.buffer,
								output.byteOffset,
								output.byteLength,
							).setUint32(0, 0, true);
						}
						return 0;
					},
					clock_time_get: (id: number, _precision: bigint, pointer: number) => {
						if (id !== 0 && id !== 1) return 28;
						const output = spanFn(pointer, 8);
						new DataView(
							output.buffer,
							output.byteOffset,
							output.byteLength,
						).setBigUint64(
							0,
							id === 0
								? clock.currentTimeNanosUnsafe()
								: clock.monotonicTimeNanosUnsafe(),
							true,
						);
						return 0;
					},
					fd_write: (fd: number, pointer: number, count: number, written: number) => {
						if (!((fd === 1 && stdoutOpen) || (fd === 2 && stderrOpen))) return 8;
						const rows = spanFn(pointer, (count >>> 0) * 8);
						const view = new DataView(rows.buffer, rows.byteOffset, rows.byteLength);
						const decoder = new TextDecoder();
						let length = 0;
						let text = "";
						for (let offset = 0; offset < rows.byteLength; offset += 8) {
							const bytes = spanFn(
								view.getUint32(offset, true),
								view.getUint32(offset + 4, true),
							);
							length += bytes.byteLength;
							if (length > 0xffff_ffff) return 28;
							text += decoder.decode(bytes, {
								stream: true,
							});
						}
						text += decoder.decode();
						if (text.length > 0) {
							if (fd === 2) console.error(text);
							else console.log(text);
						}
						const output = spanFn(written, 4);
						new DataView(output.buffer, output.byteOffset, output.byteLength).setUint32(
							0,
							length,
							true,
						);
						return 0;
					},
					fd_close: (fd: number) => {
						if (fd === 1 && stdoutOpen) {
							stdoutOpen = false;
							return 0;
						}
						if (fd === 2 && stderrOpen) {
							stderrOpen = false;
							return 0;
						}
						return 8;
					},
					fd_seek: (fd: number) =>
						(fd === 1 && stdoutOpen) || (fd === 2 && stderrOpen) ? 70 : 8,
					proc_exit: () => {
						throw failureFn(EngineErrorCode.NativeEngineFailure);
					},
				},
			});
			const exportedMemory = instance.exports.memory;
			if (!(exportedMemory instanceof WebAssembly.Memory))
				throw failureFn(EngineErrorCode.NativeEngineFailure);
			memory = exportedMemory;
			const exportFn = (name: string) => {
				const callableFn = instance.exports[name];
				if (typeof callableFn !== "function")
					throw failureFn(EngineErrorCode.NativeEngineFailure);
				return (...args: number[]) => {
					try {
						const result: unknown = callableFn(...args);
						return result;
					} catch (cause) {
						closed = true;
						throw new Error("Engine instance trapped.", {
							cause,
						});
					}
				};
			};
			const initializeFn = exportFn("_initialize");
			const versionFn = exportFn("serakki_abi_version");
			const reserveFn = exportFn("serakki_input_reserve");
			const createFn = exportFn("serakki_create");
			const requestFn = exportFn("serakki_request");
			const outputPointerFn = exportFn("serakki_output_pointer");
			const outputLengthFn = exportFn("serakki_output_length");
			const closeFn = exportFn("serakki_close");
			const integerFn = (value: unknown) => {
				if (
					typeof value !== "number" ||
					!Number.isInteger(value) ||
					value < -0x8000_0000 ||
					value > 0xffff_ffff
				)
					throw failureFn(EngineErrorCode.NativeEngineFailure);
				return value >>> 0;
			};
			const outputFn = () => {
				const pointer = integerFn(outputPointerFn());
				const length = integerFn(outputLengthFn());
				// An allocating call may detach the old memory.buffer. Only this fresh view escapes, as an owned copy.
				return spanFn(pointer, length).slice();
			};
			const checkFn = (status: unknown) => {
				if (status === 0) return;
				if (status !== 1) throw failureFn(EngineErrorCode.NativeEngineFailure);
				const bytes = outputFn();
				const decoded = decodeEngineMessageFn(bytes);
				if (!decoded.ok) throw failureFn(EngineErrorCode.NativeEngineFailure);
				const parsed = EngineErrorSchema.safeParse(decoded.value);
				if (!parsed.success) throw failureFn(EngineErrorCode.NativeEngineFailure);
				throw Object.defineProperty(
					failureFn(readEngineErrorCodeFn(parsed.data)),
					"nativeError",
					{
						value: bytes,
					},
				);
			};
			const inputFn = (value: Uint8Array) => {
				if (
					!(value instanceof Uint8Array) ||
					!(value.buffer instanceof ArrayBuffer) ||
					value.byteLength > 0xffff_ffff
				)
					throw failureFn(EngineErrorCode.InvalidNativeArguments);
				if (value.byteLength === 0) {
					try {
						new Uint8Array(value.buffer);
					} catch {
						throw failureFn(EngineErrorCode.InvalidNativeArguments);
					}
				}
				if (closed) throw failureFn(EngineErrorCode.NativeEngineFailure);
				const pointer = integerFn(reserveFn(value.byteLength));
				if (pointer === 0) checkFn(1);
				spanFn(pointer, value.byteLength).set(value);
			};
			const executeFn = (operation: number, value: Uint8Array) => {
				inputFn(value);
				checkFn(requestFn(operation, value.byteLength));
				return outputFn();
			};
			const requestBytesFn = (operation: number, args: readonly unknown[]) => {
				if (args.length !== 1 || !(args[0] instanceof Uint8Array))
					throw failureFn(EngineErrorCode.InvalidNativeArguments);
				return executeFn(operation, args[0]);
			};
			initializeFn();
			if (versionFn() !== 1) throw failureFn(EngineErrorCode.NativeEngineFailure);
			try {
				inputFn(input);
				checkFn(createFn(input.byteLength));
			} catch (cause) {
				if (!closed) closeFn();
				throw cause;
			}
			const empty = new Uint8Array();
			return {
				command: (...args: unknown[]) => requestBytesFn(1, args),
				query: (...args: unknown[]) => requestBytesFn(2, args),
				control: (...args: unknown[]) => requestBytesFn(3, args),
				snapshot: () => executeFn(4, empty),
				inspectWorld: () => executeFn(6, empty),
				free: () => {
					if (closed) return;
					closed = true;
					checkFn(closeFn());
				},
			};
		},
	};
	return binding;
});
