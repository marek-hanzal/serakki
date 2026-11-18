import { Effect } from "effect";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { WebsiteRendererLayer } from "~web/website-runtime/layer/WebsiteRendererLayer";

/** Isolated Board/production documents share one diagnostics host across route reentry. */
export const activateWebsiteDocumentFx = Effect.suspend(() =>
	RendererRuntime.isInstalledFn() ? Effect.void : RendererRuntime.installFx(WebsiteRendererLayer),
);
