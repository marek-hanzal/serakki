import { Effect } from "effect";
import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import type { SerakkiElectronApi } from "~studio-electron/contract/SerakkiElectronApi";
import type { CliInstallation } from "~studio/cli-installation/service/CliInstallation";
import { createElectronInstallationCommandsFx } from "~studio/cli-installation/fx/createElectronInstallationCommandsFx";

/** Preload admission stays late; native statuses remain the installation authority. */
export const createElectronCliInstallationFx = Effect.fn("createElectronCliInstallationFx")(
	(getApiFn: () => SerakkiElectronApi.InstallationCommands<InstallationStatus>) =>
		createElectronInstallationCommandsFx(getApiFn) satisfies Effect.Effect<CliInstallation>,
);
