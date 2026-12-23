FROM node:24-bookworm-slim
WORKDIR /opt/freight
COPY manifest.json gate.mjs ./
# Deliberately writable under Unix DAC so the denial tests sandbox policy.
RUN chmod 0666 manifest.json
USER node
