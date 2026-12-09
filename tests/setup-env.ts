import "dotenv/config";
// Интеграционные тесты работают ТОЛЬКО с тестовой БД.
if (process.env.DATABASE_URL_TEST) process.env.DATABASE_URL = process.env.DATABASE_URL_TEST;
process.env.PAYMENTS_PROVIDER = "test";
process.env.TEST_PAYMENTS_SECRET ||= "test-secret";
process.env.SESSION_SECRET ||= "test-session-secret-0123456789abcdef";
process.env.APP_URL ||= "http://localhost:3000";
