import { createFileRoute } from "@tanstack/react-router";
import { createClientOnlyFn } from "@tanstack/react-start";
import { lazy } from "react";
import { useMyAuth } from "~/my/ui/MyAuthContext";

const MyProfile = lazy(
	createClientOnlyFn(() =>
		import("~/my/ui/MyProfile").then((module) => ({
			default: module.MyProfile,
		})),
	),
);

export const Route = createFileRoute("/my/dashboard/")({
	component: ProfilePage,
});

function ProfilePage() {
	return <MyProfile user={useMyAuth().user} />;
}
