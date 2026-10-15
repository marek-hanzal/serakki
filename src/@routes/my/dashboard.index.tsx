import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { useMyAuth } from "~/my/ui/MyAuthContext";

const MyProfile = lazy(() =>
	import("~/my/ui/MyProfile").then((module) => ({
		default: module.MyProfile,
	})),
);

export const Route = createFileRoute("/my/dashboard/")({
	component: ProfilePage,
});

function ProfilePage() {
	return <MyProfile user={useMyAuth().user} />;
}
