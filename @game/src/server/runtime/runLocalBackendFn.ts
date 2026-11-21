import { Effect, type FileSystem, type Path } from "effect";
import { LocalLayer } from "~/server/layer/LocalLayer";
import type { BackendRequest } from "~/client/service/BackendRequest";
import { type GameLocalBackend } from "~/server/service/GameLocalBackend";
import { type LocalServices } from "~/server/type/LocalServices";
import { runLocalRequestFn } from "~/server/runtime/runLocalRequestFn";

/** Runs one Game request with Game's backend services under the core request admission. */
export const runLocalBackendFn = <A, E>(
	context: {
		readonly local: GameLocalBackend;
		readonly request: Request;
	},
	operation: Effect.Effect<
		A,
		E,
		LocalServices | BackendRequest | FileSystem.FileSystem | Path.Path
	>,
	options: {
		readonly settle?: boolean;
	} = {},
): Promise<A> =>
	runLocalRequestFn(context, operation.pipe(Effect.provide(LocalLayer(context.local))), options);
