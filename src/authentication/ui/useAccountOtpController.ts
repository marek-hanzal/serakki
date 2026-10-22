import { useLayoutEffect, useMemo, useState, type SubmitEvent } from "react";
import { match } from "ts-pattern";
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
	const { active, readActiveFn, claimFn, releaseFn } = useExclusiveAction<AbortController>();
	const owner = useMemo(
		() => ({
			active: false,
		}),
		[
			intent,
			search.email,
			search.return,
		],
	);
	// Native Auth may already consume a code; retirement cancels observation, never retries verification.
	useLayoutEffect(() => {
		owner.active = true;
		return () => {
			owner.active = false;
			const request = readActiveFn();
			if (request === null) return;
			request.abort();
			releaseFn(request);
		};
	}, [
		owner,
		readActiveFn,
		releaseFn,
	]);
	const [invalidOwner, setInvalidFn] = useState<typeof owner>();
	const [failure, setFailureFn] = useState<{
		readonly owner: typeof owner;
		readonly cause: Cause.Cause<HostedAuthError>;
	}>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!owner.active || readActiveFn() !== null) return;
		const form = new FormData(event.currentTarget);
		const parsed = AccountOtpRequestSchema.safeParse({
			intent,
			email: form.get("email"),
			otp: form.getAll("otp").join(""),
			return: search.return,
		});
		if (!parsed.success) {
			setInvalidFn(owner);
			return;
		}
		const controller = new AbortController();
		if (!claimFn(controller)) return;
		setInvalidFn(undefined);
		const exit = await Effect.runPromiseExit(verifyBrowserAccountOtpFx(parsed.data), {
			signal: controller.signal,
		});
		if (!owner.active || readActiveFn() !== controller) return;
		if (Exit.isSuccess(exit)) {
			if (exit.value.valid)
				await navigateFn({
					href: exit.value.destination,
					reloadDocument: true,
					replace: true,
				});
			else setInvalidFn(owner);
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				await navigateFn({
					to: match(failure.value.reason)
						.with("overcrowded", () => "/register/overcrowded" as const)
						.otherwise(() =>
							intent === "login"
								? ("/login/unavailable" as const)
								: ("/register/unavailable" as const),
						),
					search: {
						return: search.return,
					},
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
		pending: active !== null,
		invalid: invalidOwner === owner,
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
