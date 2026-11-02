FROM node:20-alpine AS build
WORKDIR /app
COPY . .
ARG ROUTES_LIVE=0
RUN ROUTES_LIVE=$ROUTES_LIVE npm test && ROUTES_LIVE=$ROUTES_LIVE npm run build

FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
# Match the live response: Cloudflare must not keep a stale page across rollout.
RUN printf '%s\n' \
  'server {' \
  '  listen 80;' \
  '  root /usr/share/nginx/html;' \
  '  add_header Cache-Control "no-cache" always;' \
  '  location = /healthz {' \
  '    default_type text/plain;' \
  '    add_header Cache-Control "no-cache" always;' \
  '    return 200 "ok";' \
  '  }' \
  '  location / {' \
  '    try_files $uri /index.html;' \
  '  }' \
  '}' > /etc/nginx/conf.d/default.conf
EXPOSE 80
