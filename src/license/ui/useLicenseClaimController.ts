import { match } from "ts-pattern";
import { useEffect, useRef } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Effect, Exit } from "effect";
import { useMyAuth } from "~/my/ui/MyAuthContext";
import { requestLicenseClaimFx } from "../fx/requestLicenseClaimFx";
import type { IdSchema } from "~/game-value/schema/IdSchema";

export function useLicenseClaimController({ license }: { readonly license: IdSchema.Type }) {
	const auth = useMyAuth();
	const navigateFn = useNavigate();
	const activeRef = useRef<AbortController | null>(null);
	useEffect(() => {
		const controller = new AbortController();
		activeRef.current = controller;
		void Effect.runPromiseExit(
			requestLicenseClaimFx({
				license,
				fetchFn: auth.fetchFn,
			}),
			{
				signal: controller.signal,
			},
		).then(async (exit) => {
			if (activeRef.current !== controller || auth.isRevokedFn()) return;
			if (Exit.isSuccess(exit)) {
				await navigateFn({
					to: match(exit.value.status)
						.with("added", () => "/my/claim/$license/added" as const)
						.with("owned", () => "/my/claim/$license/owned" as const)
						.with("missing", () => "/my/claim/$license/missing" as const)
						.exhaustive(),
					params: {
						license,
					},
					replace: true,
				});
			} else {
				await navigateFn({
					to: "/my/claim/$license/unavailable",
					params: {
						license,
					},
					replace: true,
				});
			}
		});
		return () => {
			controller.abort();
			activeRef.current = null;
		};
	}, [
		auth,
		license,
		navigateFn,
	]);
}
