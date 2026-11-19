import { Effect } from "effect";
import type { CompletionStatus } from "~studio-electron/contract/cli/CompletionStatus";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import type { ShellCompletionInstallation } from "~studio/cli-installation/service/ShellCompletionInstallation";
import { createElectronInstallationCommandsFx } from "~studio/cli-installation/fx/createElectronInstallationCommandsFx";

/** Shell completion uses its own concrete status without borrowing executable state. */
export const createElectronShellCompletionInstallationFx = Effect.fn(
	"createElectronShellCompletionInstallationFx",
)(
	(getApiFn: () => SerakkiElectronApi.InstallationCommands<CompletionStatus>) =>
		createElectronInstallationCommandsFx(
			getApiFn,
		) satisfies Effect.Effect<ShellCompletionInstallation>,
);
