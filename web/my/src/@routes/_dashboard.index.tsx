import { createFileRoute } from "@tanstack/react-router";
import { lazy } from "react";
import { useMyAuth } from "../launcher/ui/MyAuthContext";

const MyProfile = lazy(() =>
	import("../launcher/ui/MyProfile").then((module) => ({
		default: module.MyProfile,
	})),
);

export const Route = createFileRoute("/_dashboard/")({
	component: ProfilePage,
});

function ProfilePage() {
	return <MyProfile user={useMyAuth().user} />;
}
