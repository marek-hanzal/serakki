import { Skb3 } from "~/engine-worker/constant/Skb3";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";

const kindByCode = new Map<number, (typeof DropItemResultKind)[keyof typeof DropItemResultKind]>(
	Object.values(DropItemResultKind).map((kind) => [
		Skb3.DropKind[kind],
		kind,
	]),
);

/** Native previews and results use the same DropKind assignment. */
export const readNativeDropKindFn = (code: unknown) =>
	typeof code === "number" ? kindByCode.get(code) : undefined;
