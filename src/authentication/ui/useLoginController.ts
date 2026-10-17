import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import type { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";

export function useLoginController({
	search = {},
}: useLoginController.Props): useLoginController.Output {
	const navigateFn = useNavigate();
	const [pending, setPendingFn] = useState(false);
	const activeRef = useRef<AbortController | null>(null);
	const [cause, setCauseFn] = useState<Cause.Cause<HostedAuthError>>();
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
		setPendingFn(true);
		const exit = await Effect.runPromiseExit(
			requestBrowserLoginFx({
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (activeRef.current !== controller) return;
		if (Exit.isSuccess(exit)) {
			await navigateFn({
				to: "/login/check-email",
				search,
			});
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				await navigateFn({
					to: "/login/unavailable",
					search,
				});
			else setCauseFn(exit.cause);
		}
		if (activeRef.current === controller) {
			activeRef.current = null;
			setPendingFn(false);
		}
	};
	if (cause !== undefined) throw cause;
	return {
		pending,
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
