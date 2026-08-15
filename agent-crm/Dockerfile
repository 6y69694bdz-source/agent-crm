FROM node:20-slim

# better-sqlite3 needs build tools to compile its native binding
RUN apt-get update && apt-get install -y python3 make g++ && rm -rf /var/lib/apt/lists/*

WORKDIR /app
COPY package*.json ./
RUN npm install --omit=dev

COPY . .

# Where the SQLite file lives — mount a persistent volume here in production
# so the database survives restarts/redeploys.
VOLUME ["/app/db"]

ENV PORT=3000
EXPOSE 3000

CMD ["node", "server.js"]
