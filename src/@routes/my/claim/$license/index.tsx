import { createFileRoute } from "@tanstack/react-router";
import { LicenseClaimPage } from "~/license/ui/LicenseClaimPage";

export const Route = createFileRoute("/my/claim/$license/")({
	head: () => ({
		meta: [
			{
				title: "Claim your licence — Serakki",
			},
		],
	}),
	component: LicenseClaimPage,
});
