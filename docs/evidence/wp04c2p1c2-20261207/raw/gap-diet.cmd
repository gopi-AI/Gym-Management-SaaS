CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15 DB_DATABASE=gym_test_tenancy_c2p1v2 npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/diet/services/diet-meal-templates.integration.spec.ts src/diet/services/diet-tab.integration.spec.ts
PURPOSE diet meal templates and diet tab gated suites (22 + 5 skipped tests)
