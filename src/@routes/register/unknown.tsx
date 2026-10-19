import { createFileRoute } from "@tanstack/react-router";
import { RegistrationPage } from "~/registration/ui/RegistrationPage";

export const Route = createFileRoute("/register/unknown")({
	head: () => ({
		meta: [
			{
				title: "Create your Serakki account",
			},
		],
	}),
	component: () => (
		<RegistrationPage
			title={
				<>
					No account yet.
					<br />
					<em className="text-accent-paper not-italic">Let’s make one.</em>
				</>
			}
		/>
	),
});
