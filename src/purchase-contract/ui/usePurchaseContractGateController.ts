import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useLayoutEffect, useMemo } from "react";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { PurchaseContractNoticeSchema } from "../schema/PurchaseContractNoticeSchema";
import type { PurchaseContractAcknowledgmentSchema } from "../schema/PurchaseContractAcknowledgmentSchema";
import { readPendingPurchaseContractsFn } from "../serverfn/readPendingPurchaseContractsFn";
import { acknowledgePurchaseContractFn } from "../serverfn/acknowledgePurchaseContractFn";

export namespace usePurchaseContractGateController {
	export interface Props {
		readonly purpose: "play" | "download";
	}
	export interface Output {
		readonly result: AsyncResult.AsyncResult<
			readonly PurchaseContractNoticeSchema.Type[],
			unknown
		>;
		readonly notice: PurchaseContractNoticeSchema.Type | undefined;
		readonly continueFn: () => void;
	}
}

/** The mounted account owns one acknowledgment and its fresh server recheck before content mounts. */
export const usePurchaseContractGateController = ({
	purpose,
}: usePurchaseContractGateController.Props): usePurchaseContractGateController.Output => {
	const auth = useMyAuth();
	const registry = use(RegistryContext);
	const owner = useMemo(() => {
		const view = {
			active: false,
		};
		const atom = Atom.fn(
			(acknowledgment: PurchaseContractAcknowledgmentSchema.Type | undefined) =>
				Effect.tryPromise(async (signal) => {
					if (!view.active || auth.isRevokedFn())
						throw new Error("The account has changed.");
					if (acknowledgment !== undefined) {
						const response = await acknowledgePurchaseContractFn({
							data: acknowledgment,
							fetch: auth.fetchFn,
							signal,
						});
						if (response !== null) throw new Error("Confirmation was not saved.");
					}
					signal.throwIfAborted();
					if (!view.active || auth.isRevokedFn())
						throw new Error("The account has changed.");
					const response = await readPendingPurchaseContractsFn({
						fetch: auth.fetchFn,
						signal,
					});
					if (response instanceof Response)
						throw new Error("Purchase documents are unavailable.");
					signal.throwIfAborted();
					return PurchaseContractNoticeSchema.array().parse(response);
				}),
		).pipe(Atom.setIdleTTL(0));
		return {
			view,
			atom,
		};
	}, [
		auth,
		registry,
		purpose,
	]);
	const [result, submitFn] = useAtom(owner.atom);
	const notice = Option.getOrUndefined(AsyncResult.value(result))?.[0];
	useLayoutEffect(() => {
		owner.view.active = true;
		if (registry.get(owner.atom)._tag === "Initial" && !registry.get(owner.atom).waiting)
			submitFn(undefined);
		return () => {
			owner.view.active = false;
		};
	}, [
		owner,
		registry,
		submitFn,
	]);
	return {
		result,
		notice,
		continueFn: () => {
			const current = registry.get(owner.atom);
			const pending = Option.getOrUndefined(AsyncResult.value(current))?.[0];
			if (!owner.view.active || auth.isRevokedFn() || current.waiting) return;
			if (current._tag === "Success" && current.value.length === 0) return;
			if (pending?.id !== notice?.id || pending?.sha256 !== notice?.sha256) return;
			submitFn(
				notice === undefined
					? undefined
					: {
							id: notice.id,
							sha256: notice.sha256,
						},
			);
		},
	};
};
