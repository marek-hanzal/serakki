import { Effect } from "effect";
import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { createElectronInstallationCommandsFx } from "~/cli-installation/fx/createElectronInstallationCommandsFx";

/** Preload admission stays late; native statuses remain the installation authority. */
export const createElectronCliInstallationFx = Effect.fn("createElectronCliInstallationFx")(
	(getApiFn: () => SerakkiElectronApi.InstallationCommands<InstallationStatus>) =>
		createElectronInstallationCommandsFx(getApiFn) satisfies Effect.Effect<CliInstallation>,
);
