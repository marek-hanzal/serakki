import type { HTMLAttributes } from "react";

declare module "react" {
	namespace JSX {
		interface IntrinsicElements {
			"pagefind-modal-trigger": HTMLAttributes<HTMLElement> & {
				readonly placeholder?: string;
			};
			"pagefind-modal": HTMLAttributes<HTMLElement>;
		}
	}
}
