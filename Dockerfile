# Letterduel in een container:  docker build -t letterduel . && docker run -p 3000:3000 -v letterduel-data:/app/server/data letterduel
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY public ./public
COPY server ./server
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
VOLUME ["/app/server/data"]
# gratis Render-server heeft 512 MB: V8 houdt de heap klein (anders groeit hij tot de container gaat swappen)
CMD ["node", "--max-old-space-size=320", "server/server.js"]
