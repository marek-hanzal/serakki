import type { Effect } from "effect";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import type { MailError } from "../error/MailError";

export interface WelcomeMail {
	readonly sendFx: (user: AuthenticatedUserSchema.Type) => Effect.Effect<void, MailError>;
}
