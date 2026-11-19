import { RegistryContext } from "@effect/atom-react";
import { useRouter } from "@tanstack/react-router";
import { useContext, useLayoutEffect, useMemo } from "react";
import { SettingsCommandAtom } from "~studio/application-settings/atom/SettingsCommandAtom";
import { useModelContext } from "~studio/application-settings/ui/useModelContext";

export namespace useCliMutationAdmission {
	export interface Output {
		readonly blocked: boolean;
		readonly canMutateFn: () => boolean;
	}
}

/** A mounted CLI control admits mutations; its Atom retains accepted filesystem settlement. */
export const useCliMutationAdmission = (): useCliMutationAdmission.Output => {
	const registry = useContext(RegistryContext);
	const router = useRouter();
	const { blocked } = useModelContext();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			registry,
			router,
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
	return {
		blocked,
		canMutateFn: () =>
			owner.active &&
			router.state.status !== "pending" &&
			registry.get(SettingsCommandAtom).kind !== "pending",
	};
};
