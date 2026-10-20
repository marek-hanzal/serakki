import { Effect, type FileSystem, type Path } from "effect";
import { BackendRequest } from "~/application-backend/service/BackendRequest";
import { type LocalBackend } from "~/application-backend/service/LocalBackend";
import { type LocalServices } from "~/application-backend/type/LocalServices";
import { runLocalRequestFn } from "~/application-backend/runtime/runLocalRequestFn";
/** Native server functions cannot acquire filesystem capabilities in a cloud process. */
export const runLocalBackendFn = <A, E>(
	admitted: {
		readonly local: LocalBackend;
		readonly request: Request;
	},
	operation: Effect.Effect<
		A,
		E,
		LocalServices | BackendRequest | FileSystem.FileSystem | Path.Path
	>,
	options: {
		readonly events?: boolean;
		readonly settle?: boolean;
	} = {},
): Promise<A> => runLocalRequestFn(admitted.local, operation, options, admitted.request);
