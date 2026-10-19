import {
	useMemo,
	useRef,
	type ClipboardEvent,
	type FocusEvent,
	type InputEvent as ReactInputEvent,
	type KeyboardEvent,
	type RefCallback,
} from "react";
import { EmailOtp } from "../constant/EmailOtp";

export function useAccountOtpInput(): useAccountOtpInput.Output {
	// These are handles to the native draft, not a second copy of its digits.
	const inputs = useRef<(HTMLInputElement | null)[]>([]);
	const inputRefFns = useMemo(
		() =>
			Array.from(
				{
					length: EmailOtp.length,
				},
				(_, index) => (input: HTMLInputElement | null) => {
					inputs.current[index] = input;
				},
			),
		[],
	);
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
	const focusFn = (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select();
	const inputFn = (index: number, event: ReactInputEvent<HTMLInputElement>) => {
		const input = event.nativeEvent;
		enterFn(
			index,
			input instanceof InputEvent && input.data?.length === 1
				? input.data
				: event.currentTarget.value,
		);
	};
	const pasteFn = (index: number, event: ClipboardEvent<HTMLInputElement>) => {
		event.preventDefault();
		enterFn(index, event.clipboardData.getData("text"));
	};
	const keyDownFn = (index: number, event: KeyboardEvent<HTMLInputElement>) => {
		if (event.key === "Backspace" && !event.currentTarget.value && index > 0) {
			event.preventDefault();
			const previous = inputs.current[index - 1];
			if (previous) {
				previous.value = "";
				previous.focus();
			}
		}
	};
	return {
		inputRefFns,
		focusFn,
		inputFn,
		pasteFn,
		keyDownFn,
	};
}

export namespace useAccountOtpInput {
	export interface Output {
		readonly inputRefFns: readonly RefCallback<HTMLInputElement>[];
		readonly focusFn: (event: FocusEvent<HTMLInputElement>) => void;
		readonly inputFn: (index: number, event: ReactInputEvent<HTMLInputElement>) => void;
		readonly pasteFn: (index: number, event: ClipboardEvent<HTMLInputElement>) => void;
		readonly keyDownFn: (index: number, event: KeyboardEvent<HTMLInputElement>) => void;
	}
}
