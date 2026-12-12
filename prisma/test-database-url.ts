/** Tests wipe data, so refuse to point them at anything but a database named *_test. */
export function getTestDatabaseUrl() {
  const url = process.env.TEST_DATABASE_URL;
  if (!url || !new URL(url).pathname.endsWith("_test")) {
    throw new Error(
      "TEST_DATABASE_URL must point to a database ending in _test",
    );
  }
  return url;
}
