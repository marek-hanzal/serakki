import { Cause, Effect } from "effect";
import { GameIncidentSnapshotSchema } from "~/game-incident/schema/GameIncidentSnapshotSchema";
import { GameIncidentWriteSchema } from "~/game-incident/schema/GameIncidentWriteSchema";
import type { GameIncidentStorage } from "~/installed-game/service/GameIncidentStorage";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";
import { GameIncidentFiles } from "~shared/GameIncidentMetadata";

/** Disposable reports use desktop files, with uploads owned by the renderer's scope. */
export const createRemoteGameIncidentStorageFx = Effect.fn("createRemoteGameIncidentStorageFx")(
	function* ({ fileSystem }: createRemoteGameIncidentStorageFx.Props) {
		const scope = yield* Effect.scope;
		const root = `game/incidents/${GameIncidentFiles.directory}/`;
		const encoder = new TextEncoder();
		const reportFailureFx = (cause: Cause.Cause<unknown>) =>
			Cause.hasInterruptsOnly(cause)
				? Effect.void
				: Effect.sync(() =>
						console.warn("Serakki could not write the latest game incident.", cause),
					);
		return {
			writeFx: (incident) =>
				Effect.gen(function* () {
					const files = yield* Effect.try(() => {
						const parsed = GameIncidentWriteSchema.parse(incident);
						const snapshot = GameIncidentSnapshotSchema.parse(
							JSON.parse(parsed.gameJson),
						);
						return [
							{
								path: `${root}${GameIncidentFiles.game}`,
								bytes: encoder.encode(JSON.stringify(snapshot)),
								contentType: "application/json",
							},
							{
								path: `${root}${GameIncidentFiles.save}`,
								bytes: Uint8Array.from(parsed.saveBytes),
								contentType: "application/octet-stream",
							},
							{
								path: `${root}${GameIncidentFiles.incident}`,
								bytes: encoder.encode(parsed.text.incident),
								contentType: "text/markdown; charset=utf-8",
							},
							{
								path: `${root}${GameIncidentFiles.failure}`,
								bytes: encoder.encode(parsed.text.failure),
								contentType: "text/markdown; charset=utf-8",
							},
							{
								path: `${root}${GameIncidentFiles.history}`,
								bytes: encoder.encode(parsed.text.history),
								contentType: "text/markdown; charset=utf-8",
							},
							{
								path: `${root}${GameIncidentFiles.runtimeState}`,
								bytes: encoder.encode(parsed.text.runtimeState),
								contentType: "text/markdown; charset=utf-8",
							},
						];
					});
					yield* fileSystem.writeFilesFx(files).pipe(
						Effect.catchCause(reportFailureFx),
						Effect.forkIn(scope, {
							startImmediately: true,
						}),
					);
				}).pipe(Effect.catchCause(reportFailureFx), Effect.asVoid),
		} satisfies GameIncidentStorage;
	},
);

export namespace createRemoteGameIncidentStorageFx {
	export interface Props {
		readonly fileSystem: RemoteFileSystem;
	}
}
