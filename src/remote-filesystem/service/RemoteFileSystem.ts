import { Context, type Effect, type Result } from "effect";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";

/** Paths are relative to the admitted account directory and keep the desktop file layout. */
export interface RemoteFileSystem {
	readonly readFx: (path: string) => Effect.Effect<Uint8Array | null, unknown>;
	readonly writeFx: (
		path: string,
		bytes: Uint8Array,
		contentType?: string,
	) => Effect.Effect<void, unknown>;
	readonly removeFx: (path: string) => Effect.Effect<void, unknown>;
	/** Per-file read failures remain local; signing/admission failures and interruption fail the batch. */
	readonly readFilesFx: (
		paths: readonly string[],
	) => Effect.Effect<ReadonlyMap<string, Result.Result<Uint8Array | null, unknown>>, unknown>;
	readonly writeFilesFx: (
		files: readonly RemoteFileSystem.FileWrite[],
	) => Effect.Effect<void, unknown>;
	readonly removeFilesFx: (paths: readonly string[]) => Effect.Effect<void, unknown>;
	readonly listFx: (prefix: string) => Effect.Effect<readonly RemoteFileSystem.File[], unknown>;
	readonly statFx: (path: string) => Effect.Effect<RemoteFileSystem.Stat | null, unknown>;
	readonly urlFx: (path: string, version: string) => Effect.Effect<MediaUrl, unknown>;
	/** Direct object access retains the inventory revision independently of presentation CDN URLs. */
	readonly downloadUrlFx?: (
		path: string,
		version: string,
		etag?: string,
	) => Effect.Effect<MediaUrl, unknown>;
}

export namespace RemoteFileSystem {
	export interface FileWrite {
		readonly path: string;
		readonly bytes: Uint8Array;
		readonly contentType?: string;
	}
	export interface Stat {
		readonly size: number;
		readonly modifiedAtMs: number;
		readonly etag?: string;
	}
	export interface File extends Stat {
		readonly path: string;
	}
}

export const RemoteFileSystem = Context.Service<RemoteFileSystem>("RemoteFileSystem");
