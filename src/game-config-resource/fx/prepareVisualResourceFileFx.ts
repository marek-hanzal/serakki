import { readFile, stat, writeFile } from "node:fs/promises";
import { extname } from "node:path";
import { Effect } from "effect";
import { withNodeImageProcessingFx } from "~/image-processing/fx/withNodeImageProcessingFx";
import { prepareVisualResourceFx } from "./prepareVisualResourceFx";

export namespace prepareVisualResourceFileFx {
	export interface Props {
		readonly source: string;
		readonly target: string;
		readonly uid: string;
		readonly type: "artwork" | "image";
	}
}

/** Filesystem staging surrounds the same byte pipeline used in browser Studio. */
export const prepareVisualResourceFileFx = Effect.fn("prepareVisualResourceFileFx")(
	function* ({ source, target, uid, type }: prepareVisualResourceFileFx.Props) {
		if (type === "image" && extname(source).toLowerCase() === ".avif")
			return {
				path: source,
				size: (yield* Effect.tryPromise(() => stat(source))).size,
			};
		// Upload cleanup owns the input path; finish its native read before that scope can remove it.
		const input = yield* Effect.tryPromise(() => readFile(source)).pipe(Effect.uninterruptible);
		const bytes = yield* prepareVisualResourceFx({
			bytes: input,
			name: source,
			uid,
			type,
		});
		if (bytes === input)
			return {
				path: source,
				size: input.byteLength,
			};
		// Join the short filesystem write before its staging owner removes the directory.
		yield* Effect.tryPromise(() => writeFile(target, bytes)).pipe(Effect.uninterruptible);
		return {
			path: target,
			size: bytes.byteLength,
		};
	},
	withNodeImageProcessingFx,
	Effect.mapError(
		(cause) =>
			new Error(
				cause instanceof Error ? cause.message : "Visual resource could not be prepared.",
				{
					cause,
				},
			),
	),
);
