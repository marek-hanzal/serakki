import { useState, type SubmitEvent } from "react";
import { match } from "ts-pattern";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { requestBrowserRegistrationFx } from "~/registration/fx/requestBrowserRegistrationFx";
import type { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { useAccountRequestLifetime } from "~/authentication/ui/useAccountRequestLifetime";

export function useRegistrationController({
	search = {},
}: useRegistrationController.Props): useRegistrationController.Output {
	const navigateFn = useNavigate();
	const { owner, pending, readActiveFn, claimFn, releaseFn, readNavigationAdmittedFn } =
		useAccountRequestLifetime({
			returnTo: search.return,
		});
	const [failure, setFailureFn] = useState<{
		readonly owner: typeof owner;
		readonly cause: Cause.Cause<RegistrationError>;
	}>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (!readNavigationAdmittedFn() || readActiveFn() !== null) return;
		const form = new FormData(event.currentTarget);
		const parsed = RegistrationRequestSchema.safeParse({
			email: form.get("email"),
			terms: form.get("terms") === "on",
			adult: form.get("adult") === "on",
			return: search.return,
		});
		if (!parsed.success) {
			await navigateFn({
				to: "/register/unavailable",
				search: {
					return: search.return,
				},
			});
			return;
		}
		const controller = new AbortController();
		if (!claimFn(controller)) return;
		const exit = await Effect.runPromiseExit(
			requestBrowserRegistrationFx({
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (!owner.active || readActiveFn() !== controller) return;
		if (Exit.isSuccess(exit)) {
			if (readNavigationAdmittedFn())
				await navigateFn({
					to: "/register/check-email",
					search: {
						return: search.return,
						email: parsed.data.email,
					},
				});
		} else {
			// A pending departure cannot swallow an owned defect or mixed Cause.
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof RegistrationError) {
				if (readNavigationAdmittedFn())
					await navigateFn({
						to: match(failure.value.reason)
							.with("exists", () => "/register/exists" as const)
							.with("overcrowded", () => "/register/overcrowded" as const)
							.with("session", "unavailable", () => "/register/unavailable" as const)
							.exhaustive(),
						search: {
							return: search.return,
						},
					});
			} else
				setFailureFn({
					owner,
					cause: exit.cause,
				});
		}
		releaseFn(controller);
	};
	if (failure?.owner === owner) throw failure.cause;
	return {
		pending,
		submitFn,
		readNavigationAdmittedFn,
	};
}
export namespace useRegistrationController {
	export interface Props {
		readonly search?: RegistrationSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly readNavigationAdmittedFn: () => boolean;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
