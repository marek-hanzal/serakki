import type { AnyRouter, LinkComponentProps, RegisteredRouter } from "@tanstack/react-router";
import type { ButtonAnchor } from "~/primitive/type/ButtonAnchor";

export type ButtonLinkProps<
	TRouter extends AnyRouter = RegisteredRouter,
	TFrom extends string = string,
	TTo extends string | undefined = undefined,
	TMaskFrom extends string = TFrom,
	TMaskTo extends string = "",
> = LinkComponentProps<ButtonAnchor, TRouter, TFrom, TTo, TMaskFrom, TMaskTo>;
