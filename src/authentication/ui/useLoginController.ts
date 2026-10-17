import { useEffect, useRef, type SubmitEvent } from "react";
import { useMutation } from "@tanstack/react-query";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { loginMutationOptions } from "~/authentication/mutation/loginMutationOptions";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import type { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";

export function useLoginController({
	search = {},
}: useLoginController.Props): useLoginController.Output {
	const navigateFn = useNavigate();
	const mutation = useMutation(loginMutationOptions);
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
		const parsed = LoginRequestSchema.safeParse({
			email: new FormData(event.currentTarget).get("email"),
			return: search.return,
		});
		if (!parsed.success) {
			await navigateFn({
				to: "/login/unavailable",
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
						to: "/login/check-email",
						search,
					});
				},
				async (cause: Cause.Cause<HostedAuthError>) => {
					if (activeRef.current !== controller) return;
					const failure = readExactCauseFailureFn(cause);
					if (!(Option.isSome(failure) && failure.value instanceof HostedAuthError))
						return;
					await navigateFn({
						to: "/login/unavailable",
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
export namespace useLoginController {
	export interface Props {
		readonly search?: LoginSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
