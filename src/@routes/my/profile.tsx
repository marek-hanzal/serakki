import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { useMyAuth } from "~/my/ui/MyAuthContext";
import { MyDocument } from "~/my/ui/MyDocument";

const MyProfile = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyProfile").then((module) => ({
			default: module.MyProfile,
		})),
	),
);

export const Route = createFileRoute("/my/profile")({
	head: () => ({
		meta: [
			{
				title: "Profile — Serakki Hub",
			},
		],
	}),
	component: createClientOnlyFn(ProfilePage),
});

function ProfilePage() {
	return (
		<MyDocument>
			<MyProfile user={useMyAuth().user} />
		</MyDocument>
	);
}
