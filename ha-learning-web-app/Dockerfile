# hadolint ignore=DL3002
# Home Assistant add-ons intentionally keep the Supervisor base image's root user
# so `/data` remains writable for the SQLite progress database and mounted
# Supervisor paths such as `/share/...` remain readable without extra UID mapping.
# This add-on also avoids privileged mode and extra Linux capabilities, so root
# is scoped to the container's normal Supervisor-managed filesystem access.
# We intentionally keep the base image's default user instead of forcing a
# custom UID/GID, because the Home Assistant Supervisor supplies `/data` and
# mapped host paths with permissions that are expected to work with that default.
FROM ghcr.io/home-assistant/base:3.24-2026.06.1

ARG BUILD_ARCH
ARG BUILD_VERSION

LABEL \
  io.hass.version="${BUILD_VERSION}" \
  io.hass.type="app" \
  io.hass.arch="${BUILD_ARCH}"

RUN apk add --no-cache python3

ENV PYTHONUNBUFFERED=1
WORKDIR /app

COPY app /app
COPY run.sh /run.sh
RUN chmod a+x /run.sh

CMD ["/run.sh"]
