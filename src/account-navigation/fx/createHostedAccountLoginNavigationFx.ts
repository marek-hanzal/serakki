import { Effect } from "effect";
import { HostedAccountRouter } from "../config/HostedAccountRouter";
import { HostedAccountRouteDefinitions } from "../config/HostedAccountRouteDefinitions";

/** Authentication supplies intent; the document supplies its current URL and replacement capability. */
export const createHostedAccountLoginNavigationFx = Effect.fn(
	"createHostedAccountLoginNavigationFx",
)(({ myOrigin, readCurrentUrlFn, replaceFn }: createHostedAccountLoginNavigationFx.Props) =>
	Effect.sync(
		() =>
			({
				requestLoginFn: ({ returnToCurrent }: { readonly returnToCurrent: boolean }) => {
					const login = HostedAccountRouter.buildLocation({
						to: HostedAccountRouteDefinitions.login.path,
						search: {
							return: returnToCurrent ? readCurrentUrlFn() : undefined,
						},
					});
					replaceFn(new URL(login.href, myOrigin).href);
				},
			}) as const satisfies createHostedAccountLoginNavigationFx.Output,
	),
);

export namespace createHostedAccountLoginNavigationFx {
	export interface Props {
		readonly myOrigin: string;
		readonly readCurrentUrlFn: () => string;
		readonly replaceFn: (url: string) => void;
	}
	export interface Output {
		readonly requestLoginFn: (props: { readonly returnToCurrent: boolean }) => void;
	}
}
