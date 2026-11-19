import { Context, type Effect } from "effect";
import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";

/** Installation authority for the packaged executable launcher. */
export interface CliInstallation {
	readonly readFx: Effect.Effect<InstallationStatus, unknown>;
	readonly installFx: Effect.Effect<InstallationStatus, unknown>;
	readonly replaceFx: Effect.Effect<InstallationStatus, unknown>;
	readonly uninstallFx: Effect.Effect<InstallationStatus, unknown>;
}

export const CliInstallation = Context.Service<CliInstallation>("CliInstallation");
