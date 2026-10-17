import { useEffect, useRef, type SubmitEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { registrationMutationOptions } from "~/registration/mutation/registrationMutationOptions";
import type { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

export function useRegistrationController({
	search = {},
}: useRegistrationController.Props): useRegistrationController.Output {
	const navigateFn = useNavigate();
	const mutation = useMutation(registrationMutationOptions);
	const activeRef = useRef<AbortController | null>(null);
	useEffect(
		() => () => {
			activeRef.current?.abort();
			activeRef.current = null;
		},
		[],
	);
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (activeRef.current) return;
		const form = new FormData(event.currentTarget);
		const parsed = RegistrationRequestSchema.safeParse({
			email: form.get("email"),
			terms: form.get("terms") === "on",
			return: search.return,
		});
		if (!parsed.success) {
			await navigateFn({
				to: "/register/unavailable",
				search,
			});
			return;
		}
		const controller = new AbortController();
		activeRef.current = controller;
		await mutation
			.mutateAsync({
				input: parsed.data,
				signal: controller.signal,
			})
			.then(
				async () => {
					if (activeRef.current !== controller) return;
					await navigateFn({
						to: "/register/check-email",
						search,
					});
				},
				async (cause: Cause.Cause<RegistrationError>) => {
					if (activeRef.current !== controller) return;
					const failure = readExactCauseFailureFn(cause);
					if (!(Option.isSome(failure) && failure.value instanceof RegistrationError))
						return;
					await navigateFn({
						to:
							failure.value.reason === "exists"
								? "/register/exists"
								: "/register/unavailable",
						search,
					});
				},
			);
		if (activeRef.current === controller) {
			activeRef.current = null;
		}
	};
	return {
		pending: mutation.isPending,
		submitFn,
	};
}
export namespace useRegistrationController {
	export interface Props {
		readonly search?: RegistrationSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
