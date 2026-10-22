import { RegistryContext, useAtom } from "@effect/atom-react";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import { use, useLayoutEffect, useMemo, type MouseEventHandler } from "react";
import { z } from "zod";
import { useMyAuth } from "~/my/ui/useMyAuth";
import { downloadPurchaseContractFn } from "../serverfn/downloadPurchaseContractFn";

export namespace usePurchaseContractDownloadController {
	export interface Props {
		readonly id: string;
	}
	export interface Output {
		readonly pending: boolean;
		readonly failed: boolean;
		readonly downloadFn: MouseEventHandler<HTMLButtonElement>;
	}
}

/** A signed destination belongs only to this document's current account and mounted control. */
export const usePurchaseContractDownloadController = ({
	id,
}: usePurchaseContractDownloadController.Props): usePurchaseContractDownloadController.Output => {
	const auth = useMyAuth();
	const registry = use(RegistryContext);
	const { atom, lifetime } = useMemo(() => {
		const lifetime = {
			active: false,
		};
		const atom = Atom.fn((_: void) =>
			Effect.tryPromise(async (signal) => {
				if (!lifetime.active || auth.isRevokedFn()) return;
				const url = z.url().parse(
					await downloadPurchaseContractFn({
						data: {
							id,
						},
						fetch: auth.fetchFn,
						signal,
					}),
				);
				signal.throwIfAborted();
				if (!lifetime.active || auth.isRevokedFn()) return;
				// Bunny ignores attachment metadata and response overrides; direct navigation opens HTML inline.
				const response = await fetch(url, {
					credentials: "omit",
					cache: "no-store",
					signal,
				});
				if (!response.ok) {
					await response.body?.cancel();
					throw new Error("The purchase contract could not be downloaded.");
				}
				const blob = await response.blob();
				signal.throwIfAborted();
				return blob;
			}).pipe(
				Effect.flatMap((blob) => {
					if (blob === undefined || !lifetime.active || auth.isRevokedFn())
						return Effect.void;
					return Effect.acquireUseRelease(
						Effect.sync(() => URL.createObjectURL(blob)),
						(objectUrl) =>
							Effect.try(() => {
								if (!lifetime.active || auth.isRevokedFn()) return;
								const anchor = document.createElement("a");
								anchor.href = objectUrl;
								anchor.download = "serakki-contract.html";
								anchor.click();
							}).pipe(
								// Keep the URL through a browser timer turn even if the view retires after the click.
								Effect.andThen(Effect.sleep(1)),
								Effect.uninterruptible,
							),
						(objectUrl) => Effect.sync(() => URL.revokeObjectURL(objectUrl)),
					);
				}),
			),
		).pipe(Atom.setIdleTTL(0));
		return {
			atom,
			lifetime,
		};
	}, [
		auth,
		id,
		registry,
	]);
	useLayoutEffect(() => {
		lifetime.active = true;
		return () => {
			lifetime.active = false;
		};
	}, [
		lifetime,
	]);
	const [result, submitFn] = useAtom(atom);
	return {
		pending: result.waiting,
		failed: result._tag === "Failure",
		downloadFn: (event) => {
			if (
				!lifetime.active ||
				event.currentTarget.disabled ||
				auth.isRevokedFn() ||
				registry.get(atom).waiting
			)
				return;
			submitFn();
		},
	};
};
