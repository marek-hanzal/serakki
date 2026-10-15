import { useCallback, useEffect, useRef, useState } from "react";
import { RegistrationRequestSchema } from "~/registration/schema/RegistrationRequestSchema";
import { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";

declare const __SERAKKI_TERMS_VERSION__: string;

export function useRegistrationController({
	apiUrl = import.meta.env.VITE_SERAKKI_API_URL,
	termsVersion = __SERAKKI_TERMS_VERSION__,
}: useRegistrationController.Props) {
	const [state, setState] = useState<useRegistrationController.State>(() => {
		const query = new URLSearchParams(window.location.search);
		if (query.get("complete") === "1")
			return {
				type: "completing",
			};
		return {
			type: "form",
			error: query.has("error")
				? "The link is invalid or has expired. Request a new one."
				: undefined,
		};
	});
	const pending = useRef<AbortController | null>(null);
	const requestFn = useCallback(
		async (path: string, body: unknown, signal: AbortSignal) => {
			if (!apiUrl) throw new Error("Registration is currently unavailable.");
			return fetch(`${apiUrl.replace(/\/$/, "")}/registration${path}`, {
				method: "POST",
				credentials: "include",
				headers: {
					"Content-Type": "application/json",
				},
				body: JSON.stringify(body),
				signal: AbortSignal.any([
					signal,
					AbortSignal.timeout(15_000),
				]),
			});
		},
		[
			apiUrl,
		],
	);
	const completeFn = useCallback(async () => {
		if (pending.current) return;
		const controller = new AbortController();
		pending.current = controller;
		setState({
			type: "completing",
		});
		try {
			const response = await requestFn("/complete", {}, controller.signal);
			if (controller.signal.aborted) return;
			if (response.status === 401) {
				setState({
					type: "form",
					error: "The link is invalid or has expired. Request a new one.",
				});
				return;
			}
			if (!response.ok) throw new Error("Account setup could not be completed.");
			const user = AuthenticatedUserSchema.parse(await response.json());
			if (!controller.signal.aborted)
				setState({
					type: "complete",
					user,
				});
		} catch {
			if (!controller.signal.aborted)
				setState({
					type: "retry",
				});
		} finally {
			if (pending.current === controller) pending.current = null;
		}
	}, [
		requestFn,
	]);
	useEffect(() => {
		if (new URLSearchParams(window.location.search).get("complete") === "1") void completeFn();
		return () => {
			pending.current?.abort();
			pending.current = null;
		};
	}, [
		completeFn,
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
		try {
			const response = await requestFn("", parsed.data, controller.signal);
			if (response.status === 409) {
				if (!controller.signal.aborted)
					setState({
						type: "form",
						error: "The terms changed. Reload this page and accept the current version.",
					});
				return;
			}
			if (!response.ok) throw new Error("The email could not be sent.");
			if (!controller.signal.aborted)
				setState({
					type: "sent",
					email: parsed.data.email,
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
		termsVersion,
		submitFn,
		completeFn,
	};
}

export namespace useRegistrationController {
	export interface Props {
		readonly apiUrl?: string;
		readonly termsVersion?: string;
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
