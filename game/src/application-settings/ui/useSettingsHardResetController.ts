import { useRouter } from "@tanstack/react-router";
import { RegistryContext, useAtomRef, useAtomValue } from "@effect/atom-react";
import * as AtomRef from "effect/reactivity/AtomRef";
import { useContext, useLayoutEffect, useMemo } from "react";
import { useModelContext } from "~/application-settings/ui/useModelContext";
import { SettingsCommandAtom } from "~/application-settings/atom/SettingsCommandAtom";
import { SettingsHardResetAtom } from "~/application-settings/atom/SettingsHardResetAtom";

export namespace useSettingsHardResetController {
	export interface Output {
		readonly armed: boolean;
		readonly pending: boolean;
		readonly disabled: boolean;
		readonly error: string | undefined;
		readonly requestResetFn: () => void;
	}
}

/** Consent belongs to this mounted control; an accepted reset remains registry-owned. */
export const useSettingsHardResetController = (): useSettingsHardResetController.Output => {
	const registry = useContext(RegistryContext);
	const router = useRouter();
	const { blocked } = useModelContext();
	const state = useAtomValue(SettingsHardResetAtom);
	const owner = useMemo(
		() => ({
			active: false,
			confirmation: AtomRef.make<symbol | null>(null),
		}),
		[
			registry,
			router,
		],
	);
	const confirmation = useAtomRef(owner.confirmation);
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
		};
	}, [
		owner,
	]);
	const requestResetFn = () => {
		if (
			!owner.active ||
			router.state.status === "pending" ||
			registry.get(SettingsCommandAtom).kind === "pending"
		)
			return;
		const live = registry.get(SettingsHardResetAtom);
		if (live.kind === "pending" || live.kind === "fatal") return;
		if (owner.confirmation.value !== confirmation) return;
		if (confirmation === null) {
			owner.confirmation.set(Symbol());
			return;
		}
		// Consume this exact consent before admission; a delayed callback cannot borrow the next one.
		owner.confirmation.set(null);
		registry.set(SettingsHardResetAtom, undefined);
	};
	if (state.kind === "fatal") throw state.cause;
	let error: string | undefined;
	if (state.kind === "error")
		error = state.error instanceof Error ? state.error.message : String(state.error);
	return {
		armed: confirmation !== null,
		pending: state.kind === "pending",
		disabled: blocked,
		error,
		requestResetFn,
	};
};
