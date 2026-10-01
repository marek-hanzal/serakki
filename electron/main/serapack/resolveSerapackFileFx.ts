import { Effect, type FileSystem } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import { listSerapackFilesFx } from "./listSerapackFilesFx";

export namespace resolveSerapackFileFx {
	export interface Props {
		readonly root: string;
		readonly packageId: string;
		readonly source: SerakkiElectronApi.SerapackFile["source"];
		readonly fileSystem: FileSystem.FileSystem;
	}
}

/** Resolves one metadata identity through the same bounded admission as catalog discovery. */
export const resolveSerapackFileFx = Effect.fn("resolveSerapackFileFx")(
	({ packageId, ...source }: resolveSerapackFileFx.Props) =>
		listSerapackFilesFx(source).pipe(
			Effect.map((files) => files.find((file) => file.packageId === packageId) ?? null),
		),
);
