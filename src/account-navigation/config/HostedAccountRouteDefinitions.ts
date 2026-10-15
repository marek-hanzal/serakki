import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

/** Account views and server return validation share these inert typed route contracts. */
export const HostedAccountRouteDefinitions = {
	login: {
		path: "/login",
		validateSearch: LoginSearchSchema,
	},
	register: {
		path: "/register",
		validateSearch: RegistrationSearchSchema,
	},
} as const;
