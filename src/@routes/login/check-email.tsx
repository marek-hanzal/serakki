import { createFileRoute } from "@tanstack/react-router";
import { AccountOtpForm } from "~/authentication/ui/AccountOtpForm";
import { AccountOtpSearchSchema } from "~/authentication/schema/AccountOtpSearchSchema";

export const Route = createFileRoute("/login/check-email")({
	validateSearch: AccountOtpSearchSchema,
	head: () => ({
		meta: [
			{
				title: "Enter your code — Serakki",
			},
		],
	}),
	component: () => (
		<AccountOtpForm
			intent="login"
			search={Route.useSearch()}
		/>
	),
});
