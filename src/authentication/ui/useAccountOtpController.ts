import { useCallback, useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "../error/HostedAuthError";
import { AccountOtpRequestSchema } from "../schema/AccountOtpRequestSchema";
import type { AccountOtpSearchSchema } from "../schema/AccountOtpSearchSchema";
import { verifyBrowserAccountOtpFx } from "../fx/verifyBrowserAccountOtpFx";

export function useAccountOtpController({
	intent,
	search,
}: useAccountOtpController.Props): useAccountOtpController.Output {
	const navigateFn = useNavigate();
	const retireFn = useCallback((controller: AbortController) => controller.abort(), []);
	const { active, readActiveFn, claimFn, releaseFn } =
		useExclusiveAction<AbortController>(retireFn);
	const [invalid, setInvalidFn] = useState(false);
	const [cause, setCauseFn] = useState<Cause.Cause<HostedAuthError>>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (readActiveFn() !== null) return;
		const form = new FormData(event.currentTarget);
		const parsed = AccountOtpRequestSchema.safeParse({
			intent,
			email: form.get("email"),
			otp: form.getAll("otp").join(""),
			return: search.return,
		});
		if (!parsed.success) {
			setInvalidFn(true);
			return;
		}
		const controller = new AbortController();
		if (!claimFn(controller)) return;
		setInvalidFn(false);
		const exit = await Effect.runPromiseExit(verifyBrowserAccountOtpFx(parsed.data), {
			signal: controller.signal,
		});
		if (readActiveFn() !== controller) return;
		if (Exit.isSuccess(exit)) {
			if (exit.value.valid)
				await navigateFn({
					href: exit.value.destination,
					reloadDocument: true,
					replace: true,
				});
			else setInvalidFn(true);
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				await navigateFn({
					to: intent === "login" ? "/login/unavailable" : "/register/unavailable",
					search: {
						return: search.return,
					},
				});
			else setCauseFn(exit.cause);
		}
		releaseFn(controller);
	};
	if (cause !== undefined) throw cause;
	return {
		pending: active !== null,
		invalid,
		submitFn,
	};
}
export namespace useAccountOtpController {
	export interface Props {
		readonly intent: AccountOtpRequestSchema.Type["intent"];
		readonly search: AccountOtpSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly invalid: boolean;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
