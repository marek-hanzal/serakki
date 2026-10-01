import { Effect } from "effect";
import type { SerakkiElectronApi } from "~electron/contract/SerakkiElectronApi";
import type { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { createElectronInstallationCommandsFx } from "~/cli-installation/fx/createElectronInstallationCommandsFx";

/** Preload admission stays late; native statuses remain the installation authority. */
export const createElectronCliInstallationFx = Effect.fn("createElectronCliInstallationFx")(
	(
		getApiFn: () => Pick<
			SerakkiElectronApi.Api["cli"],
			"statusFn" | "installFn" | "replaceFn" | "uninstallFn"
		>,
	) => createElectronInstallationCommandsFx(getApiFn) satisfies Effect.Effect<CliInstallation>,
);
