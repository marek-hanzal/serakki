import { RegistryContext, useAtom, useAtomValue } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type * as AsyncResult from "effect/reactivity/AsyncResult";
import { useContext, useLayoutEffect, useMemo, useState } from "react";
import type { EntitlementError } from "~/entitlement/error/EntitlementError";
import { RuntimeIdentityFx } from "~/runtime-identity/context/RuntimeIdentityFx";
import type { StripeError } from "~/stripe/error/StripeError";
import { completeBrowserCheckoutFx } from "~/stripe/fx/completeBrowserCheckoutFx";
import { readSettledAsyncResultErrorFx } from "~/ui/fx/readSettledAsyncResultErrorFx";
import { MyCatalogAtom } from "../atom/MyCatalogAtom";
import type { MyCatalog } from "../service/MyCatalog";

export namespace useCheckoutController {
	export type Stage = "preparing" | "confirming" | "refreshing";
	export interface Props {
		readonly catalog: MyCatalog;
		readonly license: string;
		readonly consent?: string;
		readonly country?: string;
		readonly initialCommand?: "checkout" | "refresh";
		readonly onConfirmedFx?: Effect.Effect<void>;
		readonly onCompleteFx?: Effect.Effect<void, EntitlementError>;
	}
	export interface Output {
		readonly elementFn: (element: HTMLDivElement | null) => void;
		readonly result: AsyncResult.AsyncResult<void, StripeError | EntitlementError>;
		readonly stage: Stage;
		readonly retryFn: () => void;
		readonly refreshFn: () => void;
	}
}

/** One mounted purchase owns creation, native confirmation and refresh. A refresh retry never repeats payment. */
export const useCheckoutController = ({
	catalog,
	license,
	consent,
	country,
	initialCommand = "checkout",
	onConfirmedFx,
	onCompleteFx,
}: useCheckoutController.Props): useCheckoutController.Output => {
	const registry = useContext(RegistryContext);
	const [element, elementFn] = useState<HTMLDivElement | null>(null);
	const stageAtom = useMemo(
		() => Atom.make<useCheckoutController.Stage>("preparing").pipe(Atom.setIdleTTL(0)),
		[
			catalog,
			license,
			consent,
			country,
			initialCommand,
			element,
			onCompleteFx,
			onConfirmedFx,
		],
	);
	const stage = useAtomValue(stageAtom);
	const atom = useMemo(
		() =>
			Atom.fn((command: "checkout" | "refresh") =>
				Effect.gen(function* () {
					if (command === "checkout") {
						yield* Effect.sync(() => registry.set(stageAtom, "preparing"));
						if (element === null)
							return yield* Effect.die("Checkout mount is missing.");
						const attempt = yield* yield* RuntimeIdentityFx;
						const checkout = yield* catalog.createCheckoutFx({
							license,
							consent,
							country,
							attempt,
						});
						yield* Effect.sync(() => registry.set(stageAtom, "confirming"));
						yield* completeBrowserCheckoutFx({
							checkout,
							element,
						});
						if (onConfirmedFx !== undefined) {
							// A routed completion publishes its reload-safe return state; that successor owns refresh.
							yield* onConfirmedFx;
							return;
						}
					}
					yield* Effect.sync(() => registry.set(stageAtom, "refreshing"));
					yield* catalog.refreshFx;
					yield* Effect.sync(() => registry.refresh(MyCatalogAtom(catalog)));
					if (onCompleteFx !== undefined) yield* onCompleteFx;
				}),
			).pipe(Atom.setIdleTTL(0)),
		[
			catalog,
			license,
			consent,
			country,
			element,
			registry,
			onCompleteFx,
			onConfirmedFx,
			stageAtom,
		],
	);
	const admission = useMemo(
		() => ({
			active: false,
		}),
		[
			atom,
			registry,
		],
	);
	const [result, submitFn] = useAtom(atom);
	useLayoutEffect(() => {
		admission.active = true;
		return () => {
			admission.active = false;
		};
	}, [
		admission,
	]);
	useLayoutEffect(() => {
		if (
			element !== null &&
			registry.get(atom)._tag === "Initial" &&
			!registry.get(atom).waiting
		)
			submitFn(initialCommand);
	}, [
		element,
		initialCommand,
		registry,
		atom,
		submitFn,
	]);
	return {
		elementFn,
		result,
		stage,
		retryFn: () => {
			if (!admission.active || initialCommand === "refresh") return;
			const current = registry.get(atom);
			if (current.waiting || current._tag !== "Failure") return;
			const error = Effect.runSync(readSettledAsyncResultErrorFx(current));
			if (error?._tag !== "StripeError") return;
			if (error.reason === "country-unavailable") {
				window.location.reload();
				return;
			}
			// A failed opening gets a fresh attempt with this purchase's exact accepted consent.
			submitFn("checkout");
		},
		refreshFn: () => {
			if (!admission.active) return;
			const current = registry.get(atom);
			if (current.waiting || current._tag === "Initial") return;
			if (
				current._tag !== "Success" &&
				Effect.runSync(readSettledAsyncResultErrorFx(current))?._tag !== "EntitlementError"
			)
				return;
			submitFn("refresh");
		},
	};
};
