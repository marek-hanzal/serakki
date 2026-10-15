import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { Cause, Effect, Exit, Option } from "effect";
import { readExactCauseFailureFn } from "~/application-diagnostics/fn/readExactCauseFailureFn";
import { HostedAuthError } from "~/authentication/error/HostedAuthError";
import { requestBrowserLoginFx } from "~/authentication/fx/requestBrowserLoginFx";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";
import type { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";

export function useLoginController({
	apiUrl = import.meta.env.VITE_SERAKKI_API_URL,
	search = {},
}: useLoginController.Props): useLoginController.Output {
	const [state, setState] = useState<useLoginController.State>(() => ({
		type: "form",
		error:
			search.error !== undefined
				? "The link is invalid or has expired. Request a new one."
				: undefined,
	}));
	const pending = useRef<AbortController | null>(null);
	const [cause, setCauseFn] = useState<Cause.Cause<HostedAuthError>>();
	useEffect(
		() => () => {
			pending.current?.abort();
			pending.current = null;
		},
		[],
	);
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending.current) return;
		const data = LoginRequestSchema.safeParse({
			email: new FormData(event.currentTarget).get("email"),
			return: search.return,
		});
		if (!data.success || !apiUrl) {
			setState({
				type: "form",
				error: "Enter a valid email to sign in.",
			});
			return;
		}
		const controller = new AbortController();
		pending.current = controller;
		setState({
			type: "sending",
		});
		const exit = await Effect.runPromiseExit(
			requestBrowserLoginFx({
				apiUrl,
				input: data.data,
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
				email: data.data.email,
			});
		else {
			const failure = readExactCauseFailureFn(exit.cause);
			if (Option.isSome(failure) && failure.value instanceof HostedAuthError)
				setState({
					type: "form",
					error: "The email could not be sent. Please try again.",
				});
			else setCauseFn(exit.cause);
		}
	};
	if (cause !== undefined) throw cause;
	return {
		state,
		submitFn,
	};
}
export namespace useLoginController {
	export interface Props {
		readonly apiUrl?: string;
		readonly search?: LoginSearchSchema.Type;
	}
	export interface Output {
		readonly state: State;
		readonly submitFn: (event: SubmitEvent<HTMLFormElement>) => Promise<void>;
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
		  };
}
