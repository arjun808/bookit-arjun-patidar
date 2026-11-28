const fs = require('node:fs');

if (fs.existsSync('.env')) {
  process.loadEnvFile('.env');
}

const baseConfig = {
  dialect: 'postgres',
  host: process.env.POSTGRES_HOST || 'localhost',
  port: Number(process.env.POSTGRES_PORT || 5432),
  username: process.env.POSTGRES_USER || 'postgres',
  password: process.env.POSTGRES_PASSWORD || 'postgres',
  database: process.env.POSTGRES_DB || 'bookit',
};

module.exports = {
  development: baseConfig,
  test: baseConfig,
  production: baseConfig,
};
