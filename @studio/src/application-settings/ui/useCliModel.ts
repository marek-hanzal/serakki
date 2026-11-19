import { RegistryContext, useAtom } from "@effect/atom-react";
import { useContext, useEffect } from "react";
import { match, P } from "ts-pattern";
import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { type InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import { CliCommandAtom } from "~studio/application-settings/atom/CliCommandAtom";
import { type CliState } from "~studio/application-settings/type/CliState";
import { useCliMutationAdmission } from "~studio/application-settings/ui/useCliMutationAdmission";
export namespace useCliModel {
	export interface Output {
		readonly installationStatus: CliState<InstallationStatus>;
		readonly installationDescription: string;
		readonly installationPending: boolean;
		readonly installationDisabled: boolean;
		readonly installationActionLabel: string;
		readonly toggleInstallationFn: () => void;
	}
}

export const useCliModel = (): useCliModel.Output => {
	const { translate } = useGameTranslation();
	const describeInstallationFn = (status: InstallationStatus | undefined) =>
		match(status)
			.with(undefined, () => translate("Checking whether serakki-cli can be installed…"))
			.with(
				{
					type: "installed",
				},
				({ commandPath }) => `${translate("serakki-cli is installed.")} ${commandPath}`,
			)
			.with(
				{
					type: "not-installed",
				},
				({ commandPath }) =>
					`${translate("Install serakki-cli. Its directory must be on your shell PATH.")} ${commandPath}`,
			)
			.with(
				{
					type: P.union("repairable", "conflict", "unavailable"),
				},
				({ message }) => message,
			)
			.exhaustive();

	const registry = useContext(RegistryContext);
	const admission = useCliMutationAdmission();
	const [state, runCommandFn] = useAtom(CliCommandAtom);
	useEffect(() => {
		runCommandFn("read");
	}, [
		runCommandFn,
	]);

	const status = "status" in state ? state.status : undefined;
	const pending = state.kind === "pending";
	return {
		installationStatus: state,
		installationDescription: describeInstallationFn(status),
		installationPending: pending,
		installationDisabled:
			admission.blocked ||
			state.kind === "uninitialized" ||
			state.kind === "loading" ||
			(state.kind === "error" && status === undefined) ||
			(status?.type === "conflict" && !status.replaceable) ||
			status?.type === "unavailable",
		installationActionLabel: match(status?.type)
			.with("installed", () => "Uninstall")
			.with("repairable", () => "Repair")
			.with("conflict", () => "Replace")
			.with(undefined, "not-installed", "unavailable", () => "Install")
			.exhaustive(),
		toggleInstallationFn: () => {
			if (!admission.canMutateFn()) return;
			const live = registry.get(CliCommandAtom);
			// Replacement consent belongs to this exact observed file status, including a repeated conflict.
			if (status === undefined || !("status" in live) || live.status !== status) return;
			runCommandFn(
				match(status.type)
					.with("installed", () => "uninstall" as const)
					.with("conflict", () => "replace" as const)
					.with("repairable", "not-installed", "unavailable", () => "install" as const)
					.exhaustive(),
			);
		},
	};
};
