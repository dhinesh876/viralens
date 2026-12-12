import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    testTimeout: 60_000,
    hookTimeout: 60_000,
    fileParallelism: false,
    env: {
      EMBEDDINGS_PROVIDER: 'fake',
      JWT_SECRET: 'test-secret-test-secret-test',
      MONGODB_URI: process.env.TEST_MONGODB_URI ?? 'mongodb://127.0.0.1:27017/?directConnection=true',
      MONGODB_DB: 'viralens_test',
      SEARCH_MODE: 'local',
      DEV_SHOW_RESET_LINK: 'true',
      UPLOAD_DIR: './data/test-uploads',
    },
  },
});
