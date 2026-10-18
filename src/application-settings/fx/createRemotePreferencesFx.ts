import { Effect } from "effect";
import { createPreferencesFx } from "~/application-settings/fx/createPreferencesFx";
import type { RemoteFileSystem } from "~/remote-filesystem/service/RemoteFileSystem";

/** The account document owns the same snapshot as desktop, persisted directly to Bunny. */
export const createRemotePreferencesFx = Effect.fn("createRemotePreferencesFx")(function* ({
	fileSystem,
	readyFx,
}: {
	readonly fileSystem: RemoteFileSystem;
	readonly readyFx?: Effect.Effect<void, unknown>;
}) {
	return yield* createPreferencesFx({
		readyFx,
		readFx: fileSystem.readFx("game/preferences.json"),
		writeFx: (bytes) => fileSystem.writeFx("game/preferences.json", bytes, "application/json"),
	});
});
