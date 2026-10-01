import { Effect } from "effect";

export namespace createElectronInstallationCommandsFx {
	export interface Api<Status> {
		readonly statusFn: () => Promise<Status>;
		readonly installFn: () => Promise<Status>;
		readonly replaceFn: () => Promise<Status>;
		readonly uninstallFn: () => Promise<Status>;
	}
}

/** Shares native admission and failure mapping while each installation keeps its own status. */
export const createElectronInstallationCommandsFx = Effect.fn(
	"createElectronInstallationCommandsFx",
)(<Status>(getApiFn: () => createElectronInstallationCommandsFx.Api<Status>) =>
	Effect.sync(() => ({
		readFx: Effect.tryPromise({
			try: () => getApiFn().statusFn(),
			catch: (cause) => cause,
		}),
		installFx: Effect.tryPromise({
			try: () => getApiFn().installFn(),
			catch: (cause) => cause,
		}),
		replaceFx: Effect.tryPromise({
			try: () => getApiFn().replaceFn(),
			catch: (cause) => cause,
		}),
		uninstallFx: Effect.tryPromise({
			try: () => getApiFn().uninstallFn(),
			catch: (cause) => cause,
		}),
	})),
);
