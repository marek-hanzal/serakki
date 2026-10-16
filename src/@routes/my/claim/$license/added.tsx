import { createFileRoute } from "@tanstack/react-router";
import { PrimaryButtonLink } from "~/ui/ui/Button";
import { LicenseClaimNotice } from "~/license/ui/LicenseClaimNotice";

export const Route = createFileRoute("/my/claim/$license/added")({
	head: () => ({
		meta: [
			{
				title: "It’s yours. Welcome aboard. — Serakki",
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
			title="It’s yours. Welcome aboard."
			action={
				<PrimaryButtonLink to="/my/dashboard/catalog">Open the catalog</PrimaryButtonLink>
			}
		>
			<p>This licence has been added to your account. You can find it in My Serakki.</p>
		</LicenseClaimNotice>
	);
}
