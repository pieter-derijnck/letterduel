# Letterduel in een container:  docker build -t letterduel . && docker run -p 3000:3000 -v letterduel-data:/app/server/data letterduel
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
COPY public ./public
COPY server ./server
ENV NODE_ENV=production PORT=3000
EXPOSE 3000
VOLUME ["/app/server/data"]
CMD ["node", "server/server.js"]
