const path = require('node:path');

const root = __dirname;
const serverDir = path.join(root, 'apps/server');

module.exports = {
  apps: [
    {
      name: 'octo-system',
      cwd: serverDir,
      script: './dist/index.js',
      env: {
        NODE_ENV: 'production',
        HOST: '0.0.0.0',
        PORT: '3001',
        DB_PATH: path.join(root, 'data', 'octo.db'),
      },
      autorestart: true,
    },
    {
      name: 'octo-system',
      cwd: root,
      script: 'pnpm',
      args: '--filter @octo/web preview',
      interpreter: 'none',
      env: {
        NODE_ENV: 'production',
      },
      autorestart: true,
    },
  ],
};
