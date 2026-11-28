import { Environment, validate } from './env.validation';

describe('validate', () => {
  const validEnv = {
    NODE_ENV: 'development',
    PORT: '3000',
    POSTGRES_HOST: 'localhost',
    POSTGRES_PORT: '5432',
    POSTGRES_USER: 'postgres',
    POSTGRES_PASSWORD: 'postgres',
    POSTGRES_DB: 'bookit',
  };

  it('parses and returns valid environment variables', () => {
    const result = validate(validEnv);
    expect(result.NODE_ENV).toBe(Environment.Development);
    expect(result.PORT).toBe(3000);
    expect(result.POSTGRES_PORT).toBe(5432);
    expect(result.POSTGRES_DB).toBe('bookit');
  });

  it('throws an error when required environment variables are missing', () => {
    expect(() => validate({})).toThrow();
  });

  it('throws an error when ports or NODE_ENV are invalid', () => {
    expect(() =>
      validate({
        ...validEnv,
        NODE_ENV: 'staging',
        PORT: 'not-a-port',
      }),
    ).toThrow(/NODE_ENV.*PORT/s);
  });
});
