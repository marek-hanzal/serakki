import { createRequire } from "node:module";
import { app } from "electron";
import { dirname, join, resolve } from "node:path";
import { Effect } from "effect";

export namespace loadSteamNativeFx {
	export interface Output {
		readonly openFn: (path: string) => void;
		readonly initFn: () => void;
		readonly shutdownFn: () => void;
		readonly closeFn: () => void;
		readonly identityFn: () => { id: bigint; name: string } | undefined;
		readonly enabledFn: () => boolean;
		readonly presentFn: () => boolean;
		readonly activateFn: (destination: "friends" | "store" | "community", appId: number) => void;
		readonly dispatchFn: (onActivationFn: (active: boolean) => void) => void;
		readonly attachFn?: (handle: Buffer) => () => void;
	}
}

const requireNativeFn = createRequire(import.meta.url);

export const loadSteamNativeFx = (libraryPath: string) => Effect.try(() => {
	const native: loadSteamNativeFx.Output = requireNativeFn(app.isPackaged
    ? join(dirname(libraryPath), "serakki-steam.node")
    : resolve(app.getAppPath(), "../@steam/.out", process.platform === "darwin" ? "macos" : "windows", "serakki-steam.node"));
	native.openFn(libraryPath);
	return native;
});
