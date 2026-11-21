import { useGameTranslation } from "~/game-language/ui/useGameTranslation";
import { DiagnosticsFilesAvailabilityAtom } from "~/diagnostics/atom/DiagnosticsFilesAvailabilityAtom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { Effect, Option } from "effect";
import { useAtomValue } from "@effect/atom-react";
import type { PropsWithChildren } from "react";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { ApplicationUserData } from "~/data/service/ApplicationUserData";
import { SettingsOpenActionRow } from "~/settings/ui/SettingsOpenActionRow";
import { useSettingsDirectoryController } from "~/settings/ui/useSettingsDirectoryController";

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

const SettingsUserDataControls = ({ children }: PropsWithChildren) => {
	const { translate } = useGameTranslation();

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
			{children}
			{controller.error === undefined ? null : (
				<p className="text-center text-sm text-danger">
					{translate("Opening data folder failed:")} {controller.error}
				</p>
			)}
		</>
	);
};

/**
 * Native development controls shared by routed and in-game Settings after host admission; an
 * application adds its own data controls as children.
 */
export const SettingsDev = ({ children }: PropsWithChildren) => {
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
			{canManageUserData ? (
				<SettingsUserDataControls>{children}</SettingsUserDataControls>
			) : null}
		</section>
	);
};
