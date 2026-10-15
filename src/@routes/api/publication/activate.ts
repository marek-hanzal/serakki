import { createFileRoute } from "@tanstack/react-router";
import type {} from "@tanstack/react-start";
import { Effect } from "effect";
import { z } from "zod";
import { applicationRequestMiddleware } from "~/application-backend/middleware/applicationRequestMiddleware";
import { runApplicationBackendFn } from "~/application-backend/server/runApplicationBackendFn";
import { HostedPublicationAdmissionError } from "~/hosted-publication/error/HostedPublicationAdmissionError";

const PublicationActivationSchema = z.strictObject({
	hash: z.string().regex(/^[a-f0-9]{64}$/),
});
export const Route = createFileRoute("/api/publication/activate")({
	server: {
		handlers: ({ createHandlers }) =>
			createHandlers({
				ANY: () =>
					new Response(null, {
						status: 405,
						headers: {
							Allow: "POST",
						},
					}),
				POST: {
					middleware: [
						applicationRequestMiddleware,
					],
					handler: async ({ request, context: { applicationRequest } }) => {
						const parsed = PublicationActivationSchema.safeParse(await request.json());
						if (!parsed.success)
							return Response.json(
								{
									error: "Invalid publication hash.",
								},
								{
									status: 400,
								},
							);
						if (applicationRequest.type !== "cloud")
							return new Response(null, {
								status: 503,
							});
						const { cloud } = applicationRequest;
						return runApplicationBackendFn(
							applicationRequest,
							cloud.activatePublicationFx(parsed.data.hash).pipe(
								Effect.match({
									onSuccess: () =>
										Response.json({
											hash: parsed.data.hash,
										}),
									onFailure: (error) => {
										if (error instanceof HostedPublicationAdmissionError)
											return Response.json(
												{
													error: error.message,
												},
												{
													status:
														error.reason === "candidate-mismatch"
															? 409
															: 424,
												},
											);
										throw error;
									},
								}),
							),
							{},
						);
					},
				},
			}),
	},
});
