/** The mail, form and native verifier describe the same one-time credential. */
export const EmailOtp = {
	length: 6,
	expires: 900,
	attempts: 3,
} as const;
