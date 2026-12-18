CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> REDIS_HOST=127.0.0.1 REDIS_PORT=56379 REDIS_DATABASE=15 DB_DATABASE=wp02b WP02B_ONE_CONNECTION=1 npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/crm/services/transactional-publication.integration.spec.ts
PURPOSE WP-02B transactional publication with a single writer connection
