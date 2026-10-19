import { useId, useRef } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { accountControlClassName } from "~/registration/constant/AccountControlClassName";
import { EmailOtp } from "../constant/EmailOtp";
import { useAccountOtpController } from "./useAccountOtpController";

export function AccountOtpForm(props: useAccountOtpController.Props) {
	const id = useId();
	const hydrated = useHydrated();
	const { pending, invalid, submitFn } = useAccountOtpController(props);
	// Different credentials get a fresh native draft; a return-only change retains the entered code.
	const credentials = JSON.stringify([
		props.intent,
		props.search.email,
	]);
	return (
		<form
			className={accountControlClassName.form}
			data-ui="AccountOtpForm"
			method="post"
			onSubmit={(event) => void submitFn(event)}
		>
			<h2 className={accountControlClassName.heading}>
				Your way in.
				<br />
				<em className="text-accent-paper not-italic">Check your email.</em>
			</h2>
			<p className={accountControlClassName.intro}>
				Enter the {EmailOtp.length}-digit code from your email. You can read it on any
				device. Only the latest code works, for {EmailOtp.expires / 60} minutes.
			</p>
			<label
				className={accountControlClassName.emailLabel}
				htmlFor={`${id}-email`}
			>
				Your email
			</label>
			<input
				key={`email:${credentials}`}
				className={accountControlClassName.email}
				id={`${id}-email`}
				name="email"
				type="email"
				autoComplete="email"
				defaultValue={hydrated ? props.search.email : undefined}
				required
				disabled={!hydrated || pending}
			/>
			<label
				className={`${accountControlClassName.emailLabel} mt-6`}
				htmlFor={`${id}-otp`}
			>
				Your code
			</label>
			<AccountOtpInput
				key={`code:${credentials}`}
				id={`${id}-otp`}
				disabled={!hydrated || pending}
			/>
			{invalid && (
				<p className="mt-3 text-sm text-ink">
					That code is invalid or expired. Try again or request a new one.
				</p>
			)}
			<button
				data-action="verify email code"
				className={`mt-6 ${accountControlClassName.primary}`}
				type="submit"
				disabled={!hydrated || pending}
			>
				Continue
				<ArrowUpRight className={accountControlClassName.actionIcon} />
			</button>
			<p className={accountControlClassName.licenseNote}>
				<Link
					className={accountControlClassName.link}
					to={props.intent === "login" ? "/login" : "/register"}
					search={{
						return: hydrated ? props.search.return : undefined,
					}}
				>
					Request a new code or use another email
				</Link>
			</p>
		</form>
	);
}

/** Native inputs own the draft; FormData reads their digits only when verification is submitted. */
function AccountOtpInput({ id, disabled }: { readonly id: string; readonly disabled: boolean }) {
	const inputs = useRef<(HTMLInputElement | null)[]>([]);
	const enterFn = (index: number, text: string) => {
		const digits = text.replace(/\D/g, "").slice(0, EmailOtp.length);
		// A complete pasted or autofilled code replaces every digit, regardless of the focused box.
		const start = digits.length === EmailOtp.length ? 0 : index;
		for (let offset = 0; offset < Math.max(1, digits.length); offset++) {
			const input = inputs.current[start + offset];
			if (input) input.value = digits[offset] ?? "";
		}
		if (digits.length > 0) {
			const next = inputs.current[Math.min(start + digits.length, EmailOtp.length - 1)];
			next?.focus();
			next?.select();
		}
	};
	return (
		<div
			className="grid grid-cols-6 gap-2"
			data-ui="AccountOtpInput"
		>
			{Array.from(
				{
					length: EmailOtp.length,
				},
				(_, index) => (
					<input
						key={index}
						ref={(input) => {
							inputs.current[index] = input;
						}}
						className={`${accountControlClassName.email} min-w-0 px-0! text-center font-mono`}
						id={index === 0 ? id : `${id}-${index}`}
						name="otp"
						type="text"
						inputMode="numeric"
						autoComplete={index === 0 ? "one-time-code" : "off"}
						pattern="[0-9]"
						maxLength={EmailOtp.length}
						required
						disabled={disabled}
						onFocus={(event) => event.currentTarget.select()}
						onInput={(event) => {
							const input = event.nativeEvent;
							enterFn(
								index,
								input instanceof InputEvent && input.data?.length === 1
									? input.data
									: event.currentTarget.value,
							);
						}}
						onPaste={(event) => {
							event.preventDefault();
							enterFn(index, event.clipboardData.getData("text"));
						}}
						onKeyDown={(event) => {
							if (
								event.key === "Backspace" &&
								!event.currentTarget.value &&
								index > 0
							) {
								event.preventDefault();
								const previous = inputs.current[index - 1];
								if (previous) {
									previous.value = "";
									previous.focus();
								}
							}
						}}
					/>
				),
			)}
		</div>
	);
}
