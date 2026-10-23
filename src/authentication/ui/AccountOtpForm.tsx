import { useId } from "react";
import { Link, useHydrated } from "@tanstack/react-router";
import { ArrowUpRight } from "lucide-react";
import { accountControlClassName } from "~/registration/constant/accountControlClassName";
import { EmailOtp } from "~/authentication/constant/EmailOtp";
import { useAccountOtpController } from "~/authentication/ui/useAccountOtpController";
import { useAccountOtpInput } from "~/authentication/ui/useAccountOtpInput";
export function AccountOtpForm(props: useAccountOtpController.Props) {
	const id = useId();
	const hydrated = useHydrated();
	const { pending, invalid, submitFn, readNavigationAdmittedFn } = useAccountOtpController(props);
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
					onClick={(event) => {
						if (!readNavigationAdmittedFn()) event.preventDefault();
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
	const { inputRefFns, focusFn, inputFn, pasteFn, keyDownFn } = useAccountOtpInput();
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
						ref={inputRefFns[index]}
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
						onFocus={focusFn}
						onInput={(event) => inputFn(index, event)}
						onPaste={(event) => pasteFn(index, event)}
						onKeyDown={(event) => keyDownFn(index, event)}
					/>
				),
			)}
		</div>
	);
}
