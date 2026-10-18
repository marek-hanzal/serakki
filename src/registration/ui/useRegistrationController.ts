import { useCallback, useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { requestBrowserRegistrationFx } from "~/registration/fx/requestBrowserRegistrationFx";
import type { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";
import { useExclusiveAction } from "~/ui/ui/useExclusiveAction";

export function useRegistrationController({
	search = {},
}: useRegistrationController.Props): useRegistrationController.Output {
	const navigateFn = useNavigate();
	const retireRequestFn = useCallback((controller: AbortController) => controller.abort(), []);
	const {
		active: currentRequest,
		readActiveFn,
		claimFn,
		releaseFn,
	} = useExclusiveAction<AbortController>(retireRequestFn);
	const [cause, setCauseFn] = useState<Cause.Cause<RegistrationError>>();
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (readActiveFn() !== null) return;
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
		if (!claimFn(controller)) return;
		const exit = await Effect.runPromiseExit(
			requestBrowserRegistrationFx({
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (readActiveFn() !== controller) return;
		if (Exit.isSuccess(exit)) {
			await navigateFn({
				to: "/register/check-email",
				search: {
					...search,
					email: parsed.data.email,
				},
			});
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof RegistrationError)
				await navigateFn({
					to:
						failure.value.reason === "exists"
							? "/register/exists"
							: "/register/unavailable",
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
export namespace useRegistrationController {
	export interface Props {
		readonly search?: RegistrationSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
