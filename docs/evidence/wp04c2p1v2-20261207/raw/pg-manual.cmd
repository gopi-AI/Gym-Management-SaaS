CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> DB_DATABASE=gym_test_wp04b_manual npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/finance/services/manual-settlement.integration.spec.ts
PURPOSE complete WP-04B manual-settlement suite: payment identity, replay, concurrency, ceilings, tenant isolation, atomic persistence
