import { match, P } from "ts-pattern";
import { RegistryContext, useAtom } from "@effect/atom-react";
import { useContext, useEffect, useLayoutEffect, useMemo } from "react";

import type { InstallationStatus } from "~electron/contract/cli/InstallationStatus";
import { CliCommandAtom } from "~/application-settings/atom/CliCommandAtom";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import type { CliState } from "~/application-settings/fx/createCliCommandAtomFx";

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

const describeInstallationFn = (status: InstallationStatus | undefined) =>
	match(status)
		.with(undefined, () => "Checking whether serakki-cli can be installed…")
		.with(
			{
				type: "installed",
			},
			({ commandPath }) => `serakki-cli is installed at ${commandPath}.`,
		)
		.with(
			{
				type: "not-installed",
			},
			({ commandPath }) =>
				`Install serakki-cli at ${commandPath}. Its directory must be on your shell PATH.`,
		)
		.with(
			{
				type: P.union("repairable", "conflict", "unavailable"),
			},
			({ message }) => message,
		)
		.exhaustive();

export const useCliModel = (): useCliModel.Output => {
	const registry = useContext(RegistryContext);
	const [state, runCommandFn] = useAtom(CliCommandAtom);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			registry,
		],
	);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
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
			if (!owner.active || registry.get(SettingsCommandAtom).kind === "pending") return;
			const live = registry.get(CliCommandAtom);
			// Replacement consent belongs to this exact observed file status, including a repeated conflict.
			if (status === undefined || !("status" in live) || live.status !== status) return;
			runCommandFn(
				match(status.type)
					.with("installed", () => "uninstall" as const)
					.with("conflict", () => "replace" as const)
					.with(
						"repairable",
						"not-installed",
						"unavailable",
						() => "install" as const,
					)
					.exhaustive(),
			);
		},
	};
};
