import { useEffect, useRef } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate, useRouter } from "@tanstack/react-router";
import { Cause, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationError } from "../error/RegistrationError";
import { completeRegistrationMutationOptions } from "../mutation/completeRegistrationMutationOptions";
import type { RegistrationSearchSchema } from "../schema/RegistrationSearchSchema";

export function useRegistrationFinishController({
	search,
}: {
	readonly search: RegistrationSearchSchema.Type;
}) {
	const navigateFn = useNavigate();
	const router = useRouter();
	const activeRef = useRef<AbortController | null>(null);
	const { mutateAsync: completeFn } = useMutation(completeRegistrationMutationOptions);
	useEffect(() => {
		const controller = new AbortController();
		activeRef.current = controller;
		void completeFn({
			router,
			destination: search.return,
			origin: window.location.origin,
			signal: controller.signal,
		}).then(
			async (href) => {
				if (activeRef.current !== controller) return;
				await navigateFn({
					href,
					replace: true,
				});
			},
			async (cause: Cause.Cause<RegistrationError>) => {
				if (activeRef.current !== controller) return;
				const failure = readExactCauseFailureFn(cause);
				if (Option.isSome(failure) && failure.value instanceof RegistrationError)
					await navigateFn({
						to:
							failure.value.reason === "session"
								? "/register/link-expired"
								: "/register/setup-failed",
						search,
						replace: true,
					});
			},
		);
		return () => {
			controller.abort();
			activeRef.current = null;
		};
	}, [
		completeFn,
		navigateFn,
		router,
		search.return,
	]);
}
