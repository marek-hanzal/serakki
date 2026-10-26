import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { useCliMutationAdmission } from "~/application-settings/ui/useCliMutationAdmission";
import { match, P } from "ts-pattern";
import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { useContext, useEffect } from "react";
import { type CompletionStatus } from "~electron/contract/cli/CompletionStatus";
import { CliCommandAtom } from "~/application-settings/atom/CliCommandAtom";
import { type CliState } from "~/application-settings/type/CliState";
import { CompletionCommandAtom } from "~/application-settings/atom/CompletionCommandAtom";
const shellLabelFn = (status: CompletionStatus) =>
	match(status)
		.with(
			{
				type: "unavailable",
			},
			() => "Shell",
		)
		.with(
			{
				shell: "zsh",
			},
			() => "Zsh",
		)
		.with(
			{
				shell: "bash",
			},
			() => "Bash",
		)
		.with(
			{
				shell: "fish",
			},
			() => "Fish",
		)
		.exhaustive();

export namespace useCliCompletionModel {
	export interface Output {
		readonly completionStatus: CliState<CompletionStatus>;
		readonly completionDescription: string;
		readonly completionPending: boolean;
		readonly completionDisabled: boolean;
		readonly completionActionLabel: string;
		readonly toggleCompletionFn: () => void;
	}
}

export const useCliCompletionModel = (): useCliCompletionModel.Output => {
	const { translate } = useGameTranslation();
	const describeCompletionFn = (status: CompletionStatus | undefined) =>
		match(status)
			.with(undefined, () => translate("Checking shell completion support…"))
			.with(
				{
					type: P.union("unavailable", "repairable", "conflict"),
				},
				({ message }) => message,
			)
			.with(
				{
					type: P.union("installed", "not-installed"),
				},
				(status) => {
					const location = `${shellLabelFn(status)}: ${translate(status.type === "installed" ? "Shell completion is installed." : "Shell completion can be installed.")} ${status.completionPath}`;
					return status.shell === "zsh"
						? `${location} ${translate("Add ~/.zsh/completions to fpath and run compinit once if that directory is not already loaded.")}`
						: location;
				},
			)
			.exhaustive();

	const registry = useContext(RegistryContext);
	const admission = useCliMutationAdmission();
	const installation = useAtomValue(CliCommandAtom);
	const [state, runCommandFn] = useAtom(CompletionCommandAtom);
	useEffect(() => {
		runCommandFn("read");
	}, [
		runCommandFn,
	]);
	const commandInstalled = "status" in installation && installation.status?.type === "installed";
	const status = "status" in state ? state.status : undefined;
	const pending = state.kind === "pending";
	const cleanupWithoutCommand =
		!commandInstalled && (status?.type === "installed" || status?.type === "repairable");
	const action = match({
		cleanupWithoutCommand,
		type: status?.type,
	})
		.with(
			{
				cleanupWithoutCommand: true,
			},
			{
				type: "installed",
			},
			() => ({
				command: "uninstall" as const,
				label: "Uninstall",
			}),
		)
		.with(
			{
				type: "repairable",
			},
			() => ({
				command: "install" as const,
				label: "Repair",
			}),
		)
		.with(
			{
				type: "conflict",
			},
			() => ({
				command: "replace" as const,
				label: "Replace",
			}),
		)
		.with(
			{
				type: P.union(undefined, "not-installed", "unavailable"),
			},
			() => ({
				command: "install" as const,
				label: "Install",
			}),
		)
		.exhaustive();
	const commandReady = commandInstalled && installation.kind !== "pending";
	const toggleCompletionFn = () => {
		if (!admission.canMutateFn()) return;
		const live = registry.get(CompletionCommandAtom);
		if (status === undefined || !("status" in live) || live.status !== status) return;
		if (action.command !== "uninstall") {
			// A retained installed status during CLI removal grants no new completion install or replacement.
			const cli = registry.get(CliCommandAtom);
			if (
				cli.kind === "pending" ||
				cli.kind === "loading" ||
				!("status" in cli) ||
				cli.status?.type !== "installed"
			)
				return;
		}
		runCommandFn(action.command);
	};
	return {
		completionStatus: state,
		completionDescription: describeCompletionFn(status),
		completionPending: pending,
		completionDisabled:
			admission.blocked ||
			(action.command !== "uninstall" && !commandReady) ||
			state.kind === "uninitialized" ||
			state.kind === "loading" ||
			(state.kind === "error" && status === undefined) ||
			(status?.type === "conflict" && !status.replaceable) ||
			status?.type === "unavailable",
		completionActionLabel: action.label,
		toggleCompletionFn,
	};
};
