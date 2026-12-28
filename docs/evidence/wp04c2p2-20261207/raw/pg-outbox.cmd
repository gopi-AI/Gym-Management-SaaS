CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15 DB_DATABASE=gym_test_outbox_c2p1v2 OUTBOX_TEST_DATABASE=gym_test_outbox_c2p1v2 npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/shared/outbox/outbox.service.spec.ts src/shared/outbox/outbox.poller.spec.ts src/shared/outbox/outbox-lease.integration.spec.ts src/shared/inbox/inbox.service.spec.ts
PURPOSE outbox and inbox
