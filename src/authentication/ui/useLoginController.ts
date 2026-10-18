import { useCallback, useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import type { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export function useLoginController({
	search = {},
}: useLoginController.Props): useLoginController.Output {
	const navigateFn = useNavigate();
	const retireRequestFn = useCallback((controller: AbortController) => controller.abort(), []);
	const {
		active: currentRequest,
		readActiveFn,
		claimFn,
		releaseFn,
	} = useExclusiveAction<AbortController>(retireRequestFn);
	const [cause, setCauseFn] = useState<Cause.Cause<HostedAuthError>>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (readActiveFn() !== null) return;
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
		if (readActiveFn() !== controller) return;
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
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				await navigateFn({
					to: "/login/unavailable",
					search,
				});
			else setCauseFn(exit.cause);
		}
		releaseFn(controller);
	};
	if (cause !== undefined) throw cause;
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
