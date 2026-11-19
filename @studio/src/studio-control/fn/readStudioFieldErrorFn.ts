import { isMatching, P } from "ts-pattern";

const readErrorMessageFn = (error: unknown) => {
	if (
		isMatching(
			{
				message: P.string,
			},
			error,
		)
	) {
		return error.message;
	}
	return typeof error === "string" ? error : undefined;
};

/** Reads the first user-facing message published for one registered form field. */
export const readStudioFieldErrorFn = (errors: readonly unknown[]) =>
	errors.map(readErrorMessageFn).find((message) => message !== undefined);
