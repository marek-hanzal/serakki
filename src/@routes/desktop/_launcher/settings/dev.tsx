import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Effect, Option } from "effect";
import { useAtomValue } from "@effect/atom-react";
import { createFileRoute, redirect } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { CliInstallation } from "~/cli-installation/service/CliInstallation";
import { ShellCompletionInstallation } from "~/cli-installation/service/ShellCompletionInstallation";
import { ApplicationUserData } from "~/application-data/service/ApplicationUserData";
import { SettingsHardReset } from "~/application-settings/ui/SettingsHardReset";
import { SettingsOpenActionRow } from "~/application-settings/ui/SettingsOpenActionRow";
import { useSettingsDirectoryController } from "~/application-settings/ui/useSettingsDirectoryController";
import { useCliModel } from "~/application-settings/ui/useCliModel";
import { useCliCompletionModel } from "~/application-settings/ui/useCliCompletionModel";
import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";

const SettingsCliControls = () => {
	const { translate } = useGameTranslation();

	const cli = useCliModel();
	const completion = useCliCompletionModel();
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
				description={completion.completionDescription}
				pending={completion.completionPending}
				disabled={completion.completionDisabled}
				idleLabel={completion.completionActionLabel}
				onClickFn={completion.toggleCompletionFn}
			/>
			{cli.installationStatus.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					{translate("CLI installation failed:")} {cli.installationStatus.message}
				</p>
			) : null}
			{completion.completionStatus.kind === "error" ? (
				<p className="text-center text-sm text-danger">
					{translate("Shell completion failed:")} {completion.completionStatus.message}
				</p>
			) : null}
		</>
	);
};

const SettingsDiagnostics = () => {
	const { translate } = useGameTranslation();

	const controller = useSettingsDirectoryController({
		directory: "diagnostics",
	});
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsDiagnostics"
				title="Diagnostics"
				description="Open the bounded rotating logs used to investigate crashes and broken gameplay sessions."
				pending={controller.pending}
				disabled={controller.disabled}
				idleLabel="Open logs"
				onClickFn={controller.openFn}
			/>
			{controller.error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					{translate("Diagnostics failed:")} {controller.error}
				</p>
			)}
		</>
	);
};

const SettingsUserDataControls = () => {
	const { translate } = useGameTranslation();

	const controller = useSettingsDirectoryController({
		directory: "user-data",
	});
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsUserData"
				title="Application data"
				description="Open Serakki's data root containing Studio projects, Games, saves, preferences, and logs."
				pending={controller.pending}
				disabled={controller.disabled}
				idleLabel="Open data folder"
				onClickFn={controller.openFn}
			/>
			<SettingsHardReset />
			{controller.error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					{translate("Opening data folder failed:")} {controller.error}
				</p>
			)}
		</>
	);
};

export const Route = createFileRoute("/desktop/_launcher/settings/dev")({
	beforeLoad: ({ context }) => {
		if (context.developerMode) return;
		throw redirect({
			to: "/desktop/settings/common",
			replace: true,
		});
	},
	component: createClientOnlyFn(() => {
		const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
		const canOpenDiagnostics =
			AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canOpen;
		const canInstallCli =
			SerakkiBuild.mode === "game" &&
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
