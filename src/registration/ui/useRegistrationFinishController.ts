import { useEffect, useRef, useState } from "react";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { resolveAuthReturnFx } from "~/authentication/fx/resolveAuthReturnFx";
import { RegistrationError } from "../error/RegistrationError";
import { completeBrowserRegistrationFx } from "../fx/completeBrowserRegistrationFx";
import type { RegistrationSearchSchema } from "../schema/RegistrationSearchSchema";

export function useRegistrationFinishController({
	search,
}: {
	readonly search: RegistrationSearchSchema.Type;
}) {
	const navigateFn = useNavigate();
	const router = useRouter();
	const activeRef = useRef<AbortController | null>(null);
	const [cause, setCauseFn] = useState<Cause.Cause<RegistrationError>>();
	useEffect(() => {
		const controller = new AbortController();
		activeRef.current = controller;
		const operation = Effect.gen(function* () {
			yield* completeBrowserRegistrationFx({});
			return yield* resolveAuthReturnFx({
				router,
				value: search.return,
				origins: [
					window.location.origin,
				],
				fallback: new URL(
					router.buildLocation({
						to: "/register/ready",
					}).href,
					window.location.origin,
				).href,
			});
		});
		void Effect.runPromiseExit(operation, {
			signal: controller.signal,
		}).then(async (exit) => {
			if (activeRef.current !== controller) return;
			if (Exit.isSuccess(exit)) {
				await navigateFn({
					href: exit.value,
					replace: true,
				});
			} else {
				const failure = readExactCauseFailureFn(exit.cause);
				if (Option.isSome(failure) && failure.value instanceof RegistrationError)
					await navigateFn({
						to:
							failure.value.reason === "session"
								? "/register/link-expired"
								: "/register/setup-failed",
						search,
						replace: true,
					});
				else setCauseFn(exit.cause);
			}
		});
		return () => {
			controller.abort();
			activeRef.current = null;
		};
	}, [
		navigateFn,
		router,
		search.return,
	]);
	if (cause !== undefined) throw cause;
}
