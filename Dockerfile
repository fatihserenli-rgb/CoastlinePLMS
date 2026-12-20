# PLMS in one image (step 17): the Spring Boot server, which also serves the built client.
# Used by `docker compose up` (see docker-compose.yml and "Quick start for reviewers" in README.md).

# 1. the client (React PWA)
FROM node:24-slim AS client
RUN npm install -g pnpm@12.16.1
WORKDIR /build
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY client/package.json client/
COPY desktop/package.json desktop/
# only the client: the desktop app (Electron) is not needed in the image
RUN pnpm install --frozen-lockfile --filter plms-client...
COPY rules rules
COPY client client
RUN pnpm --filter plms-client build

# 2. the server (Spring Boot jar)
FROM maven:3.9-eclipse-temurin-17 AS server
WORKDIR /build
COPY server/pom.xml .
RUN mvn -B -q dependency:go-offline
COPY server/src src
RUN mvn -B -q -DskipTests package

# 3. the running system
FROM eclipse-temurin:17-jre
WORKDIR /app
COPY --from=server /build/target/*.jar plms.jar
COPY --from=client /build/client/dist client
ENV PLMS_CLIENT_DIR=/app/client
EXPOSE 8080
HEALTHCHECK --interval=5s --timeout=3s --start-period=20s --retries=30 \
  CMD curl -fs http://localhost:8080/api/system/health || exit 1
ENTRYPOINT ["java", "-jar", "plms.jar"]
