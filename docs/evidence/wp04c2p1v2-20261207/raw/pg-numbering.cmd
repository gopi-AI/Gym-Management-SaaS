CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> DB_DATABASE=gym_test_wp04d_counter npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/finance/services/invoice-numbering.integration.spec.ts
PURPOSE invoice-numbering PostgreSQL suite (WP-04D regression under the C1 candidate)
