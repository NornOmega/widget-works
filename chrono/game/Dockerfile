# Stage 1: pack the browser code into one minified file, so the site never serves readable source.
FROM node:22-alpine AS web
WORKDIR /b
RUN npm install -g esbuild@0.24.2
COPY public ./public
COPY server/room.js server/scoring.js server/deck-core.js server/names.js ./public/
RUN esbuild public/app.js --bundle --minify --format=esm --target=es2020 --legal-comments=none \
      --charset=utf8 --outfile=out/app.js \
 && esbuild public/styles.css --minify --legal-comments=none --outfile=out/styles.css \
 && rm public/*.js public/styles.css \
 && cp -r public/. out/

FROM node:22-alpine
RUN apk add --no-cache su-exec
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
COPY server ./server
COPY --from=web /b/out ./public
COPY data ./data
COPY docker-entrypoint.sh ./
# NIGH_BUNDLED: the browser code is one bundle; the server's own modules are not served.
ENV PORT=8080 NODE_ENV=production NIGH_BUNDLED=1
EXPOSE 8080
ENTRYPOINT ["/app/docker-entrypoint.sh"]
CMD ["node", "server/index.js"]
