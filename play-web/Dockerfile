FROM node:20-alpine AS build
WORKDIR /app
COPY . .
ARG ROUTES_LIVE=0
RUN ROUTES_LIVE=$ROUTES_LIVE npm test && ROUTES_LIVE=$ROUTES_LIVE npm run build
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server{listen 80;root /usr/share/nginx/html;location = /healthz{return 200 "ok";}location /{try_files $uri /index.html;}}' > /etc/nginx/conf.d/default.conf
EXPOSE 80
