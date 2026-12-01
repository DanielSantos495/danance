-- Runs once on first start of an empty volume. One server, several databases, so the
-- dev data, integration tests, e2e tests and backup-restore drills never share rows.
CREATE DATABASE danance_test;
CREATE DATABASE danance_e2e;
CREATE DATABASE danance_restore;
