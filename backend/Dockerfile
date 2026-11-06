FROM node:24-alpine
WORKDIR /app
COPY backend/package*.json ./
RUN npm install
RUN npm ci --omit=dev
COPY backend/src ./src
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
