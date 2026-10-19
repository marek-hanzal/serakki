import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { useContext, useLayoutEffect, useMemo } from "react";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SettingsDiagnosticsCommandAtom } from "~/application-settings/atom/SettingsDiagnosticsCommandAtom";
import { SettingsUserDataCommandAtom } from "~/application-settings/atom/SettingsUserDataCommandAtom";

export namespace useSettingsDirectoryController {
	export interface Props {
		readonly directory: "diagnostics" | "user-data";
	}

	export interface Output {
		readonly pending: boolean;
		readonly error: string | undefined;
		readonly openFn: () => void;
	}
}

/** A mounted directory row admits requests; its existing Atom retains accepted settlement. */
export const useSettingsDirectoryController = ({
	directory,
}: useSettingsDirectoryController.Props): useSettingsDirectoryController.Output => {
	const registry = useContext(RegistryContext);
	const commandAtom =
		directory === "diagnostics" ? SettingsDiagnosticsCommandAtom : SettingsUserDataCommandAtom;
	const state = useAtomValue(commandAtom);
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			registry,
			commandAtom,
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
	const openFn = () => {
		if (!owner.active || registry.get(SettingsCommandAtom).kind === "pending") return;
		registry.set(commandAtom, undefined);
	};
	let error: string | undefined;
	if (state.kind === "error")
		error = state.error instanceof Error ? state.error.message : String(state.error);
	return {
		pending: state.kind === "pending",
		error,
		openFn,
	};
};
