const path = require('node:path');

module.exports = {
  apps: [
    {
      name: 'octo-api',
      cwd: __dirname,
      script: './apps/server/dist/index.js',
      env: {
        NODE_ENV: 'production',
        HOST: '127.0.0.1',
        PORT: '3001',
        DB_PATH: path.join(__dirname, 'data', 'octo.db'),
      },
      autorestart: true,
    },
  ],
};