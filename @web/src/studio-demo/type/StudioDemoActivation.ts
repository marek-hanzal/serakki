import type { RootContext } from "~/application-shell/context/RootContext";

/** The memory-project activation also names the seeded project that `/studio-demo` enters. */
export interface StudioDemoActivation extends RootContext.Activation {
	readonly demoProjectId: string;
}
