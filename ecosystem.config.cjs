const path = require('node:path');

const root = __dirname;
const serverDir = path.join(root, 'apps/server');

const env = {
  NODE_ENV: 'production',
  HOST: '0.0.0.0',
  PORT: process.env.PORT ?? '3001',
  DB_PATH: process.env.DB_PATH ?? path.join(root, 'data', 'octo.db'),
  WEB_DIST_DIR: path.join(root, 'apps/web/dist'),
};

if (process.env.OCTO_USERNAME) env.OCTO_USERNAME = process.env.OCTO_USERNAME;
if (process.env.OCTO_PASSWORD) env.OCTO_PASSWORD = process.env.OCTO_PASSWORD;
if (process.env.COOKIE_SECURE) env.COOKIE_SECURE = process.env.COOKIE_SECURE;
if (process.env.COOKIE_SAME_SITE) env.COOKIE_SAME_SITE = process.env.COOKIE_SAME_SITE;

module.exports = {
  apps: [
    {
      name: 'octo-system',
      cwd: serverDir,
      script: './dist/index.js',
      env,
      autorestart: true,
    },
  ],
};
