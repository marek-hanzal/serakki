import { DiagnosticsFilesAvailabilityAtom } from "~/application-diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Effect, Option } from "effect";
import { useAtomValue } from "@effect/atom-react";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { ApplicationUserData } from "~studio/application-data/service/ApplicationUserData";
import { SettingsOpenActionRow } from "~studio/application-settings/ui/SettingsOpenActionRow";
import { useSettingsDirectoryController } from "~studio/application-settings/ui/useSettingsDirectoryController";

const SettingsDiagnostics = () => {
	const controller = useSettingsDirectoryController({
		directory: "diagnostics",
	});
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsDiagnostics"
				title="Diagnostics"
				pending={controller.pending}
				disabled={controller.disabled}
				idleLabel="Open logs"
				onClickFn={controller.openFn}
			/>
			{controller.error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					Diagnostics failed: {controller.error}
				</p>
			)}
		</>
	);
};

const SettingsUserDataControls = () => {
	const controller = useSettingsDirectoryController({
		directory: "user-data",
	});
	return (
		<>
			<SettingsOpenActionRow
				dataUi="SettingsUserData"
				title="Application data"
				pending={controller.pending}
				disabled={controller.disabled}
				idleLabel="Open data folder"
				onClickFn={controller.openFn}
			/>
			{controller.error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					Opening data folder failed: {controller.error}
				</p>
			)}
		</>
	);
};

/** Native development controls shared by routed and in-game Settings after host admission. */
export const SettingsDev = () => {
	const diagnosticsFiles = useAtomValue(DiagnosticsFilesAvailabilityAtom);
	const canOpenDiagnostics =
		AsyncResult.isSuccess(diagnosticsFiles) && diagnosticsFiles.value.canOpen;
	const canManageUserData = Option.isSome(
		RendererRuntime.runSync(Effect.serviceOption(ApplicationUserData)),
	);
	return (
		<section
			className="grid gap-3"
			data-ui="SettingsDev"
		>
			{canOpenDiagnostics ? <SettingsDiagnostics /> : null}
			{canManageUserData ? <SettingsUserDataControls /> : null}
		</section>
	);
};
