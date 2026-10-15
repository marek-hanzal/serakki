import { useCallback, useEffect, useRef, useState } from "react";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";

import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { RegistrationError } from "~/registration/error/RegistrationError";
import { requestBrowserRegistrationFx } from "~/registration/fx/requestBrowserRegistrationFx";
import { completeBrowserRegistrationFx } from "~/registration/fx/completeBrowserRegistrationFx";
import type { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

declare const __SERAKKI_TERMS_VERSION__: string;

export function useRegistrationController({
	apiUrl = import.meta.env.VITE_SERAKKI_API_URL,
	termsVersion = __SERAKKI_TERMS_VERSION__,
	search = {},
}: useRegistrationController.Props): useRegistrationController.Output {
	const [state, setState] = useState<useRegistrationController.State>(() => {
		if (search.complete === 1)
			return {
				type: "completing",
			};
		return {
			type: "form",
			error:
				search.error !== undefined
					? "The link is invalid or has expired. Request a new one."
					: undefined,
		};
	});
	const pending = useRef<AbortController | null>(null);
	const [cause, setCauseFn] = useState<Cause.Cause<RegistrationError>>();
	const completeFn = useCallback(async () => {
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		setState({
			type: "completing",
		});
		const exit = await Effect.runPromiseExit(
			completeBrowserRegistrationFx({
				apiUrl,
			}),
			{
				signal: controller.signal,
			},
		);
		if (pending.current !== controller) return;
		pending.current = null;
		if (Exit.isSuccess(exit))
			setState({
				type: "complete",
				user: exit.value,
			});
		else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof RegistrationError) {
				setState(
					failure.value.reason === "session"
						? {
								type: "form",
								error: "The link is invalid or has expired. Request a new one.",
							}
						: {
								type: "retry",
							},
				);
			} else setCauseFn(exit.cause);
		}
	}, [
		apiUrl,
	]);
	useEffect(() => {
		if (search.complete === 1) void completeFn();
		return () => {
			pending.current?.abort();
			pending.current = null;
		};
	}, [
		completeFn,
		search.complete,
	]);
	const submitFn = async (event: React.SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending.current) return;
		const form = new FormData(event.currentTarget);
		const parsed = RegistrationRequestSchema.safeParse({
			email: form.get("email"),
			terms: form.get("terms") === "on",
			version: termsVersion,
		});
		if (!parsed.success) {
			setState({
				type: "form",
				error: "Enter your email and accept the Terms and application license.",
			});
			return;
		}
		const controller = new AbortController();
		pending.current = controller;
		setState({
			type: "sending",
		});
		const exit = await Effect.runPromiseExit(
			requestBrowserRegistrationFx({
				apiUrl,
				input: parsed.data,
			}),
			{
				signal: controller.signal,
			},
		);
		if (pending.current !== controller) return;
		pending.current = null;
		if (Exit.isSuccess(exit))
			setState({
				type: "sent",
				email: parsed.data.email,
			});
		else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof RegistrationError)
				setState({
					type: "form",
					error:
						failure.value.reason === "terms"
							? "The terms changed. Reload this page and accept the current version."
							: "The email could not be sent. Please try again.",
				});
			else setCauseFn(exit.cause);
		}
	};
	if (cause !== undefined) throw cause;
	return {
		state,
		termsVersion,
		submitFn,
		completeFn,
	};
}

export namespace useRegistrationController {
	export interface Props {
		readonly apiUrl?: string;
		readonly termsVersion?: string;
		readonly search?: RegistrationSearchSchema.Type;
	}
	export interface Output {
		readonly state: State;
		readonly termsVersion: string;
		readonly submitFn: (event: React.SubmitEvent<HTMLFormElement>) => Promise<void>;
		readonly completeFn: () => Promise<void>;
	}
	export type State =
		| {
				readonly type: "form";
				readonly error?: string;
		  }
		| {
				readonly type: "sending";
		  }
		| {
				readonly type: "sent";
				readonly email: string;
		  }
		| {
				readonly type: "completing";
		  }
		| {
				readonly type: "retry";
		  }
		| {
				readonly type: "complete";
				readonly user: AuthenticatedUserSchema.Type;
		  };
}
