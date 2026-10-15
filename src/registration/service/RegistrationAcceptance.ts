import type { Effect } from "effect";
import type { RegistrationError } from "../error/RegistrationError";

export interface RegistrationAcceptance {
	readonly issueFx: (props: {
		readonly email: string;
		readonly version: string;
	}) => Effect.Effect<string, RegistrationError>;
	readonly readFx: (
		token: string | undefined,
		email: string,
	) => Effect.Effect<
		{
			readonly version: string;
			readonly at: Date;
		},
		RegistrationError
	>;
}
