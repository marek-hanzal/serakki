import { Effect } from "effect";
import type { FilesystemWrite } from "~/filesystem-write/service/FilesystemWrite";
import { PreferenceError } from "~/application-settings/error/PreferenceError";

const encoder = new TextEncoder();

export namespace writeFilesystemPreferenceFx {
	export interface Props<Value> {
		readonly filesystemWrite: FilesystemWrite;
		readonly lock: string;
		readonly target: string;
		readonly value: Value;
		readonly operation: string;
		readonly serializeFn: (value: Value) => string;
	}
}

/** Validates, serializes and writes one filesystem preference file under its lock. */
export const writeFilesystemPreferenceFx = Effect.fn("writeFilesystemPreferenceFx")(
	<Value>({
		filesystemWrite,
		lock,
		target,
		value,
		operation,
		serializeFn,
	}: writeFilesystemPreferenceFx.Props<Value>) =>
		Effect.gen(function* () {
			const serialized = yield* Effect.try({
				try: () => serializeFn(value),
				catch: (cause) =>
					new PreferenceError({
						operation,
						cause,
					}),
			});
			yield* filesystemWrite
				.replaceFileFx({
					lock,
					target,
					bytes: encoder.encode(serialized),
				})
				.pipe(
					Effect.mapError(
						(cause) =>
							new PreferenceError({
								operation,
								cause,
							}),
					),
				);
		}),
);
