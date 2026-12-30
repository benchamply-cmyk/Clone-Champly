FROM node:22-slim AS build
WORKDIR /app
COPY package*.json tsconfig*.json ./
RUN npm ci
COPY src ./src
RUN npm run build && npm prune --omit=dev

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production MODEL_DIR=/modeles
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json ./
COPY sql ./sql
RUN mkdir /modeles && chown node:node /modeles
VOLUME /modeles
EXPOSE 8787
USER node
CMD ["node", "dist/server.js"]
