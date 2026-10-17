import { Effect } from "effect";

export namespace persistSnapshotFx {
	export interface Target {
		readonly writeFx: (bytes: Uint8Array) => Effect.Effect<void, unknown>;
	}
}

/** Serializes one detached value and confirms its write to one explicitly selected target. */
export const persistSnapshotFx = Effect.fn("persistSnapshotFx")(function* (
	snapshot: unknown,
	target: persistSnapshotFx.Target,
) {
	const bytes = yield* Effect.try(() => {
		const json = JSON.stringify(snapshot, undefined, "\t");
		if (json === undefined) throw new Error("The snapshot is not JSON serializable.");
		return new TextEncoder().encode(`${json}\n`);
	});
	yield* target.writeFx(bytes);
});
