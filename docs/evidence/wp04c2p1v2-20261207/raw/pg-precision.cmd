CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<scratch-throwaway-password-redacted> DB_DATABASE=gym_test_p1_precision npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/finance/services/monetary-precision.integration.spec.ts
DATABASE gym_test_p1_precision (clone of c2p1_template: 61 migrations) - the exact name this spec gates on
PURPOSE P-01..P-09 monetary precision on real PostgreSQL
