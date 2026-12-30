FROM node:22-slim AS build
WORKDIR /app
COPY package*.json tsconfig*.json ./
RUN npm ci
COPY src ./src
RUN npm run build && npm prune --omit=dev
# Le modèle de recherche est intégré à l'image : plus aucun téléchargement ensuite.
RUN MODEL_DIR=/modeles node dist/installer-modele.js

FROM node:22-slim
WORKDIR /app
ENV NODE_ENV=production MODEL_DIR=/modeles
COPY --from=build /modeles /modeles
COPY --from=build /app/node_modules ./node_modules
COPY --from=build /app/dist ./dist
COPY package.json MODE-EMPLOI.md ./
COPY sql ./sql
COPY web ./web
COPY referentiel ./referentiel
EXPOSE 8787
USER node
CMD ["node", "dist/server.js"]
