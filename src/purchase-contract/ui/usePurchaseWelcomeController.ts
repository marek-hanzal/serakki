import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import { use, useLayoutEffect, useMemo, useState } from "react";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { PurchaseContractNoticeSchema } from "../schema/PurchaseContractNoticeSchema";
import { acknowledgePurchaseContractFn } from "../serverfn/acknowledgePurchaseContractFn";
import { readPendingPurchaseContractsFn } from "../serverfn/readPendingPurchaseContractsFn";

const emptyNotices: readonly PurchaseContractNoticeSchema.Type[] = [];

export namespace usePurchaseWelcomeController {
	export interface Props {
		readonly notices?: readonly PurchaseContractNoticeSchema.Type[];
	}
	export interface Output {
		readonly noticeElementFn: (element: HTMLDivElement | null) => void;
		readonly notices: readonly PurchaseContractNoticeSchema.Type[];
		readonly ready: boolean;
		readonly failed: boolean;
		readonly retryFn: () => void;
	}
}

/** Only the painted Welcome notice records availability; route reads and preloads never write it. */
export const usePurchaseWelcomeController = ({
	notices: initialNotices = emptyNotices,
}: usePurchaseWelcomeController.Props): usePurchaseWelcomeController.Output => {
	const auth = useMyAuth();
	const registry = use(RegistryContext);
	const [element, noticeElementFn] = useState<HTMLDivElement | null>(null);
	const owner = useMemo(() => {
		const lifetime = {
			active: false,
		};
		const atom = Atom.fn((displayed: readonly PurchaseContractNoticeSchema.Type[]) =>
			Effect.tryPromise(async (signal) => {
				for (const notice of displayed) {
					if (!lifetime.active || auth.isRevokedFn())
						throw new Error("The account changed.");
					const response = await acknowledgePurchaseContractFn({
						data: {
							id: notice.id,
							sha256: notice.sha256,
						},
						fetch: auth.fetchFn,
						signal,
					});
					if (response !== null) throw new Error("The notice could not be saved.");
					signal.throwIfAborted();
				}
				if (!lifetime.active || auth.isRevokedFn()) throw new Error("The account changed.");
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
			lifetime,
			atom,
		};
	}, [
		auth,
		registry,
		initialNotices,
	]);
	const [result, submitFn] = useAtom(owner.atom);
	const notices = Option.getOrElse(AsyncResult.value(result), () => initialNotices);
	const ready = notices.length === 0 && !result.waiting && result._tag !== "Failure";
	useLayoutEffect(() => {
		owner.lifetime.active = true;
		return () => {
			owner.lifetime.active = false;
		};
	}, [
		owner,
	]);
	useLayoutEffect(() => {
		if (element === null || ready || result.waiting || result._tag === "Failure") return;
		let active = true;
		let frame = 0;
		const scheduleFn = () => {
			if (!active) return;
			cancelAnimationFrame(frame);
			// A frame must paint before the second callback. Hidden documents do not produce display evidence.
			frame = requestAnimationFrame(() => {
				if (!active) return;
				frame = requestAnimationFrame(() => {
					const bounds = element.getBoundingClientRect();
					if (
						// biome-ignore lint/plugin/review-long-condition: Intersection delivery can outlive the owner or the visible control. Recheck both and avoid starting another request while one is pending.
						!active ||
						!owner.lifetime.active ||
						auth.isRevokedFn() ||
						!element.isConnected ||
						document.visibilityState !== "visible" ||
						getComputedStyle(element).visibility !== "visible" ||
						bounds.width <= 0 ||
						bounds.height <= 0 ||
						bounds.bottom <= 0 ||
						bounds.top >= window.innerHeight ||
						bounds.right <= 0 ||
						bounds.left >= window.innerWidth ||
						registry.get(owner.atom).waiting
					)
						return;
					submitFn(notices);
				});
			});
		};
		const observer = new IntersectionObserver(scheduleFn);
		observer.observe(element);
		window.addEventListener("resize", scheduleFn);
		document.addEventListener("visibilitychange", scheduleFn);
		scheduleFn();
		return () => {
			// Disconnection/cancellation cannot revoke an already queued native callback.
			active = false;
			cancelAnimationFrame(frame);
			observer.disconnect();
			window.removeEventListener("resize", scheduleFn);
			document.removeEventListener("visibilitychange", scheduleFn);
		};
	}, [
		auth,
		element,
		notices,
		owner,
		ready,
		registry,
		result._tag,
		result.waiting,
		submitFn,
	]);
	return {
		noticeElementFn,
		notices,
		ready,
		failed: result._tag === "Failure",
		retryFn: () => {
			const current = registry.get(owner.atom);
			if (
				!owner.lifetime.active ||
				auth.isRevokedFn() ||
				current.waiting ||
				current._tag !== "Failure"
			)
				return;
			submitFn(notices);
		},
	};
};
