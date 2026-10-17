import type { Effect } from "effect";
import type { AuthenticatedUserSchema } from "~/authentication/schema/AuthenticatedUserSchema";
import type { MailError } from "../error/MailError";

/** Registration supplies the verified, settled account; this capability owns one bounded delivery attempt. */
export interface WelcomeMail {
	readonly sendFx: (user: AuthenticatedUserSchema.Type) => Effect.Effect<void, MailError>;
}
