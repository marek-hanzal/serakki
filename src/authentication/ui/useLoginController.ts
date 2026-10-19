import { useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { UnknownAccountError } from "~/authentication/error/UnknownAccountError";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import type { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";
import { useAccountRequestLifetime } from "./useAccountRequestLifetime";

export function useLoginController({
	search = {},
}: useLoginController.Props): useLoginController.Output {
	const navigateFn = useNavigate();
	const {
		active: currentRequest,
		readActiveFn,
		claimFn,
		releaseFn,
	} = useExclusiveAction<AbortController>();
	const owner = useAccountRequestLifetime({
		returnTo: search.return,
		readActiveFn,
		releaseFn,
	});
	const [failure, setFailureFn] = useState<{
		readonly owner: typeof owner;
		readonly cause: Cause.Cause<HostedAuthError | UnknownAccountError>;
	}>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!owner.active || readActiveFn() !== null) return;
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
		if (!claimFn(controller)) return;
		const exit = await Effect.runPromiseExit(
			requestBrowserLoginFx({
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (!owner.active || readActiveFn() !== controller) return;
		if (Exit.isSuccess(exit)) {
			await navigateFn({
				to: "/login/check-email",
				search: {
					...search,
					email: parsed.data.email,
				},
			});
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof UnknownAccountError)
				await navigateFn({
					to: "/register/unknown",
					search: {
						return: search.return,
						email: parsed.data.email,
					},
				});
			else if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				await navigateFn({
					to: "/login/unavailable",
					search,
				});
			else
				setFailureFn({
					owner,
					cause: exit.cause,
				});
		}
		releaseFn(controller);
	};
	if (failure?.owner === owner) throw failure.cause;
	return {
		pending: currentRequest !== null,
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
