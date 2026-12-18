CWD /home/cyberbeast/gym-saas-c2p1v2/source (isolated copy; src byte-identical to candidate)
CMD env RUN_DB_INTEGRATION=1 DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<redacted> DB_DATABASE=gym_test_p1_worker npx jest --runInBand --verbose --testTimeout=18000 --runTestsByPath src/memberships/c2p1v2-c15-worker.spec.ts
PURPOSE C-15: drive MembershipExpiryWorker.runOnce() -> renewDueMemberships() -> renewOne() and assert persisted discount, invoice net, pending payment, outbox and membership state
