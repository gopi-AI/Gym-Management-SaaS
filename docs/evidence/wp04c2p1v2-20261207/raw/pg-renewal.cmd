CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15 DB_DATABASE=gym_test_wp02d_slots  npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/memberships/services/memberships-discount-renewal.integration.spec.ts src/memberships/services/membership-discount-ambiguity.integration.spec.ts src/shared/workers/membership-expiry.worker.spec.ts
PURPOSE renewal, discount selection and the expiry worker (WP-04D group)
