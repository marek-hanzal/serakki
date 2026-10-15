FROM ghcr.io/jdx/mise:2026.10.7-debian
WORKDIR /app
COPY mise.toml ./
RUN mise trust /app/mise.toml && mise install node npm argc jq
ENV SERAKKI_MISE_ACTIVE=1
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm mise exec node npm -- npm ci --ignore-scripts --no-audit --no-fund
COPY . .
RUN mise exec node npm argc jq -- bash Argcfile.sh patch-dependencies
RUN mise exec node npm argc jq -- bash Argcfile.sh preview-web-build
ENTRYPOINT ["mise", "exec", "node", "npm", "argc", "jq", "--", "bash", "Argcfile.sh"]
