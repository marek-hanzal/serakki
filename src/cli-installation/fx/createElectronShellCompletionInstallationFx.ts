import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { createElectronInstallationCommandsFx } from "~/cli-installation/fx/createElectronInstallationCommandsFx";

/** Shell completion uses its own concrete status without borrowing executable state. */
export const createElectronShellCompletionInstallationFx = Effect.fn(
	"createElectronShellCompletionInstallationFx",
)(
	(getApiFn: () => SerakkiElectronApi.Api["cli"]["completion"]) =>
		createElectronInstallationCommandsFx(
			getApiFn,
		) satisfies Effect.Effect<ShellCompletionInstallation>,
);
