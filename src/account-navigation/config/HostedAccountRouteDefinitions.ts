import { LoginSearchSchema } from "~/authentication/schema/LoginSearchSchema";
import { RegistrationSearchSchema } from "~/registration/schema/RegistrationSearchSchema";

/** My views and cross-origin producers attach these same inert route contracts. */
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
