import { createFileRoute } from "@tanstack/react-router";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { LicenseClaimNotice } from "~/license/ui/LicenseClaimNotice";

export const Route = createFileRoute("/my/claim/$license/unavailable")({
	head: () => ({
		meta: [
			{
				title: "Let’s try that again. — Serakki",
			},
		],
	}),
	component: Notice,
});
function Notice() {
	const { license } = Route.useParams();
	return (
		<LicenseClaimNotice
			license={license}
			title="Let’s try that again."
			action={
				<PrimaryButtonLink
					to="/my/claim/$license"
					params={{
						license,
					}}
				>
					Try again
				</PrimaryButtonLink>
			}
		>
			<p>
				We couldn’t finish your claim. Trying again is safe, even if the first request went
				through.
			</p>
		</LicenseClaimNotice>
	);
}
