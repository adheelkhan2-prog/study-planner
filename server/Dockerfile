# Study Planner API. Build from the repository root (the API shares code in ../shared):
#   docker build -f server/Dockerfile -t study-planner-api .
#   docker run -p 4000:4000 -e JWT_SECRET=... -v sp-data:/app/server/data study-planner-api
FROM node:22-slim
WORKDIR /app
COPY shared ./shared
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev
COPY server/src ./server/src
COPY server/tsconfig.json ./server/
WORKDIR /app/server
RUN mkdir -p data && chown node:node data
ENV NODE_ENV=production PORT=4000 DB_FILE=data/study-planner.db TZ=Africa/Johannesburg
EXPOSE 4000
USER node
CMD ["npx", "tsx", "--disable-warning=ExperimentalWarning", "src/index.ts"]
