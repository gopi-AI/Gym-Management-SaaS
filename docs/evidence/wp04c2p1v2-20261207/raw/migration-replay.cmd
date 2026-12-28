CWD /home/cyberbeast/Projects/gym-saas-campaign-20261201
CMD env DB_HOST=127.0.0.1 DB_PORT=55432 DB_USERNAME=scratch DB_PASSWORD=<scratch-throwaway-password-redacted> DB_DATABASE=c2p1_template npx typeorm-ts-node-commonjs -d src/data-source.ts migration:run
PURPOSE fresh scratch schema replay: all 61 migrations from zero into c2p1_template
# NOTE: the throwaway scratch password is redacted in this record; the value exists only in the session environment file outside the repository.
