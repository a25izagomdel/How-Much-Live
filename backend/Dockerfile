FROM node:24-alpine
WORKDIR /app
COPY package*.json ./
<<<<<<< HEAD
RUN npm install
=======
>>>>>>> server-datos
RUN npm ci --omit=dev
COPY src ./src
ENV NODE_ENV=production
EXPOSE 3000
CMD ["npm", "start"]
