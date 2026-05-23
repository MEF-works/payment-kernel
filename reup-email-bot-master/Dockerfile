# reup-email-bot: optional sidecar service. No backend build steps.
FROM node:18-alpine

WORKDIR /app

COPY package*.json ./
RUN npm ci --omit=dev

COPY . .
# No build step — plain Node.js

CMD ["npm", "start"]
