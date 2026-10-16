import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { useNavigate } from "@tanstack/react-router";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { requestBrowserRegistrationFx } from "~/registration/fx/requestBrowserRegistrationFx";
import type { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

declare const __SERAKKI_TERMS_VERSION__: string;

export function useRegistrationController({
	termsVersion = __SERAKKI_TERMS_VERSION__,
	search = {},
}: useRegistrationController.Props): useRegistrationController.Output {
	const navigateFn = useNavigate();
	const [pending, setPendingFn] = useState(false);
	const activeRef = useRef<AbortController | null>(null);
	const [cause, setCauseFn] = useState<Cause.Cause<RegistrationError>>();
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
			version: termsVersion,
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
		setPendingFn(true);
		const exit = await Effect.runPromiseExit(
			requestBrowserRegistrationFx({
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (activeRef.current !== controller) return;
		if (Exit.isSuccess(exit)) {
			await navigateFn({
				to: "/register/check-email",
				search,
			});
		} else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof RegistrationError)
				await navigateFn({
					to:
						failure.value.reason === "terms"
							? "/register/terms-updated"
							: "/register/unavailable",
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
		termsVersion,
		submitFn,
	};
}
export namespace useRegistrationController {
	export interface Props {
		readonly termsVersion?: string;
		readonly search?: RegistrationSearchSchema.Type;
	}
	export interface Output {
		readonly pending: boolean;
		readonly termsVersion: string;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
	}
}
