import type { Effect } from "effect";
import type { RegistrationError } from "../error/RegistrationError";

export interface RegistrationAcceptance {
	readonly issueFx: (props: {
		readonly email: string;
	}) => Effect.Effect<string, RegistrationError>;
	readonly readFx: (
		token: string | undefined,
		email: string,
	) => Effect.Effect<
		{
			readonly at: Date;
		},
		RegistrationError
	>;
}
