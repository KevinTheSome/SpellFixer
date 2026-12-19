FROM oven/bun:1 AS build
WORKDIR /app
COPY package.json bun.lock* tsconfig*.json vite.config.ts index.html ./
COPY public ./public
COPY src ./src
COPY scripts ./scripts
ARG VITE_API_URL=http://localhost:3000
ARG SPELLFIXER_SANO_TTS=0
ENV VITE_API_URL=$VITE_API_URL
ENV SPELLFIXER_SANO_TTS=$SPELLFIXER_SANO_TTS
RUN bun install --frozen-lockfile || bun install
RUN bun run prepare:speech && bunx vite build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server { listen 80; root /usr/share/nginx/html; index index.html; location /speech/ { try_files $uri =404; } location / { try_files $uri $uri/ /index.html; } }\n' > /etc/nginx/conf.d/default.conf
EXPOSE 80
