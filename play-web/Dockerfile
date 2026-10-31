FROM node:20-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build && npm test \
 && mkdir -p dist/licenses \
 && cp node_modules/@arco-design/web-react/LICENSE dist/licenses/arco-design-LICENSE.txt \
 && cp THIRD_PARTY_NOTICES.md dist/licenses/
FROM nginx:alpine
COPY --from=build /app/dist /usr/share/nginx/html
RUN printf 'server{listen 80;root /usr/share/nginx/html;location = /healthz{return 200 "ok";}location /{try_files $uri /index.html;}}' > /etc/nginx/conf.d/default.conf
EXPOSE 80
