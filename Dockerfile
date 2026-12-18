FROM node:24-slim
ENV NODE_ENV=production PORT=3054 HOST=0.0.0.0
WORKDIR /app
COPY index.html ./
COPY js ./js
COPY css ./css
COPY vendor ./vendor
COPY samples ./samples
COPY service ./service
COPY mascot ./mascot
USER node
EXPOSE 3054
CMD ["node","service/index.mjs"]
