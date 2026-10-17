import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Effect, Option } from "effect";
import { useAtom, useAtomValue } from "@effect/atom-react";
import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { SettingsHardReset } from "~/application-settings/ui/SettingsHardReset";
import { SettingsOpenActionRow } from "~/application-settings/ui/SettingsOpenActionRow";
import { SettingsDiagnosticsCommandAtom } from "~/application-settings/atom/SettingsDiagnosticsCommandAtom";
import { SettingsUserDataCommandAtom } from "~/application-settings/atom/SettingsUserDataCommandAtom";
import { useCliModel } from "~/application-settings/ui/useCliModel";

const errorMessageFn = (error: unknown) => (error instanceof Error ? error.message : String(error));

const SettingsCliControls = () => {
	const cli = useCliModel();
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsCli"
				title="Command line"
				description={cli.installationDescription}
				pending={cli.installationPending}
				disabled={cli.installationDisabled}
				idleLabel={cli.installationActionLabel}
				onClickFn={cli.toggleInstallationFn}
			/>
			<SettingsOpenActionRow
				dataUi="SettingsCliCompletion"
				title="Shell completion"
				description={cli.completionDescription}
				pending={cli.completionPending}
				disabled={cli.completionDisabled}
				idleLabel={cli.completionActionLabel}
				onClickFn={cli.toggleCompletionFn}
			/>
			{cli.installationStatus.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					CLI installation failed: {cli.installationStatus.message}
				</p>
			) : null}
			{cli.completionStatus.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					Shell completion failed: {cli.completionStatus.message}
				</p>
			) : null}
		</>
	);
};

const SettingsDiagnostics = () => {
	const [status, openFn] = useAtom(SettingsDiagnosticsCommandAtom);
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsDiagnostics"
				title="Diagnostics"
				description="Open the bounded rotating logs used to investigate crashes and broken gameplay sessions."
				pending={status.kind === "pending"}
				idleLabel="Open logs"
				onClickFn={() => openFn(undefined)}
			/>
			{status.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					Diagnostics failed: {errorMessageFn(status.error)}
				</p>
			) : null}
		</>
	);
};

const SettingsUserDataControls = () => {
	const [status, openFn] = useAtom(SettingsUserDataCommandAtom);
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsUserData"
				title="Application data"
				description="Open Serakki's data root containing editor projects, Games, saves, preferences, and logs."
				pending={status.kind === "pending"}
				idleLabel="Open data folder"
				onClickFn={() => openFn(undefined)}
			/>
			<SettingsHardReset />
			{status.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					Opening data folder failed: {errorMessageFn(status.error)}
				</p>
			) : null}
		</>
	);
};

export const Route = createFileRoute("/desktop/_launcher/settings/dev")({
	component: createClientOnlyFn(() => {
		const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
		const canOpenDiagnostics =
			AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canOpen;
		const canInstallCli =
			Option.isSome(RendererRuntime.runSync(Effect.serviceOption(CliInstallation))) &&
			Option.isSome(
				RendererRuntime.runSync(Effect.serviceOption(ShellCompletionInstallation)),
			);
		const canManageUserData = Option.isSome(
			RendererRuntime.runSync(Effect.serviceOption(ApplicationUserData)),
		);
		return (
			<section
				className="grid gap-3"
				data-ui="SettingsDev"
			>
				{canInstallCli ? <SettingsCliControls /> : null}
				{canOpenDiagnostics ? <SettingsDiagnostics /> : null}
				{canManageUserData ? <SettingsUserDataControls /> : null}
			</section>
		);
	}),
});
