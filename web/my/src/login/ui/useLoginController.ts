import { useEffect, useRef, useState, type SubmitEvent } from "react";
import { LoginRequestSchema } from "~/authentication/schema/LoginRequestSchema";

export function useLoginController({
	apiUrl = import.meta.env.VITE_SERAKKI_API_URL,
}: useLoginController.Props) {
	const [state, setState] = useState<useLoginController.State>(() => ({
		type: "form",
		error: new URLSearchParams(window.location.search).has("error")
			? "The link is invalid or has expired. Request a new one."
			: undefined,
	}));
	const pending = useRef<AbortController | null>(null);
	useEffect(
		() => () => {
			pending.current?.abort();
		},
		[],
	);
	const returnUrl = new URLSearchParams(window.location.search).get("return") ?? undefined;
	const registration = new URL("/register/", window.location.origin);
	const submitFn = async (event: SubmitEvent<HTMLFormElement>) => {
		event.preventDefault();
		if (pending.current) return;
		const data = LoginRequestSchema.safeParse({
			email: new FormData(event.currentTarget).get("email"),
			return: returnUrl,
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
		try {
			const response = await fetch(`${apiUrl.replace(/\/$/, "")}/auth/login`, {
				method: "POST",
				headers: {
					"Content-Type": "application/json",
				},
				credentials: "include",
				body: JSON.stringify(data.data),
				signal: AbortSignal.any([
					controller.signal,
					AbortSignal.timeout(15_000),
				]),
			});
			if (!response.ok) throw new Error("Sign in email failed.");
			if (!controller.signal.aborted)
				setState({
					type: "sent",
					email: data.data.email,
				});
		} catch {
			if (!controller.signal.aborted)
				setState({
					type: "form",
					error: "The email could not be sent. Please try again.",
				});
		} finally {
			if (pending.current === controller) pending.current = null;
		}
	};
	return {
		state,
		submitFn,
		registrationHref: registration.href,
	};
}
export namespace useLoginController {
	export interface Props {
		readonly apiUrl?: string;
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
