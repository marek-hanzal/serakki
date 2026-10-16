import { createFileRoute } from "@tanstack/react-router";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { LicenseClaimNotice } from "~/license/ui/LicenseClaimNotice";

export const Route = createFileRoute("/my/claim/$license/missing")({
	head: () => ({
		meta: [
			{
				title: "Nothing to claim here. — Serakki",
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
			title="Nothing to claim here."
			action={
				<PrimaryButtonLink to="/my/dashboard/catalog">Browse the catalog</PrimaryButtonLink>
			}
		>
			<p>We couldn’t find that licence. Visit the catalog to see what’s available.</p>
		</LicenseClaimNotice>
	);
}
