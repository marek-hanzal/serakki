import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Result } from "effect";
import { Canvas } from "~/ui/ui/Canvas";
import { decodeRouteIdFn } from "~/application-shell/fn/decodeRouteIdFn";
import { encodeRouteIdFn } from "~/application-shell/fn/encodeRouteIdFn";

export const Route = createFileRoute("/my/claim/$license")({
	params: {
		parse: ({ license }) => ({
			license: Result.getOrThrowWith(
				decodeRouteIdFn(license),
				(message) => new Error(message),
			),
		}),
		stringify: ({ license }) => ({
			license: encodeRouteIdFn(license),
		}),
	},
	component: () => (
		<Canvas>
			<div className="flex size-full items-center justify-center overflow-auto p-12">
				<Outlet />
			</div>
		</Canvas>
	),
});
