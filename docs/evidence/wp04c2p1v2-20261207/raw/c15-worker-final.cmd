CWD /home/cyberbeast/gym-saas-c2p1v2/source (isolated copy)
CMD env RUN_DB_INTEGRATION=1 ... DB_DATABASE=gym_test_p1_worker npx jest --runInBand --verbose --forceExit --testTimeout=18000 --runTestsByPath src/memberships/c2p1v2-c15-worker.spec.ts
PURPOSE final C-15 worker-path run (--forceExit only because the diagnostic harness holds a pg pool handle open after the tests)
