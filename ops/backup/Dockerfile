# Backup image: pg_dump + age (encryption) + rclone (upload to R2), and nothing else.
# Build context is THIS folder (compose `build: ./ops/backup`, Railway "Root Directory"
# /ops/backup), because the repo's root .dockerignore hides `ops/` from the app image.

# Same Postgres major as Railway (17): pg_dump refuses to dump a newer server, and
# pg_restore reads only archives from its own major or older. Pinned by digest, like the
# app image, so a rebuild can never silently pull a different base.
FROM postgres:17-alpine@sha256:69bacad2d537e24ac7f3e54cf875c3f0c2e8a985a40db3f63d27ab777748cd67

# --no-cache: install without keeping the package index, so the layer stays small.
# jq compares the restore drill's table counts with the manifest.
RUN apk add --no-cache age rclone jq

COPY --chmod=755 common.sh backup.sh restore-drill.sh test-local.sh /ops/

# The base image's entrypoint is a script that boots a Postgres SERVER. This container is
# only a client, so clear it: `docker run <image> age-keygen` then runs age-keygen directly.
ENTRYPOINT []
# Least privilege: the image's built-in `postgres` user, never root.
USER postgres
WORKDIR /tmp
# Default job, what Railway's cron runs once a day: back up and exit.
CMD ["/ops/backup.sh"]
