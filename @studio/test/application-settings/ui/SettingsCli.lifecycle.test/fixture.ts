import { createElement, type ComponentProps } from "react";
import { vi } from "vitest";
import type { InstallationStatus } from "~studio-electron/contract/cli/InstallationStatus";
import type { CompletionStatus } from "~studio-electron/contract/cli/CompletionStatus";
import { readTestRendererApiFn } from "~test/support/readTestRendererApiFn";
import { renderSettings } from "../Settings.test/fixture";

export const callbacks = new Map<string, () => void>();
vi.mock("~studio/application-settings/ui/SettingsOpenActionRow", async (importOriginal) => {
	const { SettingsOpenActionRow } =
		await importOriginal<
			typeof import("~studio/application-settings/ui/SettingsOpenActionRow")
		>();
	return {
		SettingsOpenActionRow: (props: ComponentProps<typeof SettingsOpenActionRow>) => {
			callbacks.set(props.dataUi, props.onClickFn);
			return createElement(SettingsOpenActionRow, props);
		},
	};
});
export const installedCli = {
	type: "installed",
	commandPath: "/tmp/serakki-cli",
} satisfies InstallationStatus;
export const missingCli = {
	type: "not-installed",
	commandPath: "/tmp/serakki-cli",
} satisfies InstallationStatus;
export const installedCompletion = {
	type: "installed",
	shell: "zsh",
	completionPath: "/tmp/_serakki-cli",
} satisfies CompletionStatus;
export const missingCompletion = {
	type: "not-installed",
	shell: "zsh",
	completionPath: "/tmp/_serakki-cli",
} satisfies CompletionStatus;
export const readCallbackFn = (kind: "cli" | "completion") => {
	const callback = callbacks.get(kind === "cli" ? "SettingsCli" : "SettingsCliCompletion");
	if (callback === undefined) throw new Error("Missing CLI row callback.");
	return callback;
};
export const mountCliFn = async ({
	cliStatus = installedCli,
	completionStatus = installedCompletion,
	beforeProjectLoadFn,
}: {
	readonly cliStatus?: InstallationStatus;
	readonly completionStatus?: CompletionStatus;
	readonly beforeProjectLoadFn?: () => Promise<void>;
} = {}) => {
	const f = await renderSettings(
		[
			"/desktop/settings/dev",
		],
		{
			cliStatus,
			completionStatus,
			beforeProjectLoadFn,
		},
	);
	const api = readTestRendererApiFn().cli;
	const cliInstall = vi.spyOn(api, "installFn").mockResolvedValue(installedCli);
	const cliReplace = vi.spyOn(api, "replaceFn").mockResolvedValue(installedCli);
	const cliUninstall = vi.spyOn(api, "uninstallFn").mockResolvedValue(missingCli);
	const completionInstall = vi
		.spyOn(api.completion, "installFn")
		.mockResolvedValue(installedCompletion);
	const completionReplace = vi
		.spyOn(api.completion, "replaceFn")
		.mockResolvedValue(installedCompletion);
	const completionUninstall = vi
		.spyOn(api.completion, "uninstallFn")
		.mockResolvedValue(missingCompletion);
	return {
		...f,
		cliInstall,
		cliReplace,
		cliUninstall,
		completionInstall,
		completionReplace,
		completionUninstall,
	};
};
