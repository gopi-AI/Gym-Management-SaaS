CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15 DB_DATABASE=c2p1_outbox OUTBOX_TEST_DATABASE=c2p1_outbox npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/shared/outbox/outbox.service.spec.ts src/shared/outbox/outbox.poller.spec.ts src/shared/outbox/outbox-lease.integration.spec.ts src/shared/inbox/inbox.service.spec.ts
PURPOSE outbox and inbox persistence and leases
