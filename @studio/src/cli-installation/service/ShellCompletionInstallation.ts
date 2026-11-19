import { Context, type Effect } from "effect";
import type { CompletionStatus } from "~studio-electron/contract/cli/CompletionStatus";

/** Installation authority for the current shell's CLI completion file. */
export interface ShellCompletionInstallation {
	readonly readFx: Effect.Effect<CompletionStatus, unknown>;
	readonly installFx: Effect.Effect<CompletionStatus, unknown>;
	readonly replaceFx: Effect.Effect<CompletionStatus, unknown>;
	readonly uninstallFx: Effect.Effect<CompletionStatus, unknown>;
}

export const ShellCompletionInstallation = Context.Service<ShellCompletionInstallation>(
	"ShellCompletionInstallation",
);
