// OSS_S3_BUCKET_FULL_PATH takes its scheme from REACT_APP_OSS_S3_HOST when present, otherwise https.
describe("OSS_S3_BUCKET_FULL_PATH", () => {
  const originalEnv = process.env;

  const loadPath = () => {
    let path;
    jest.isolateModules(() => {
      path = require("./constants").OSS_S3_BUCKET_FULL_PATH;
    });
    return path;
  };

  beforeEach(() => {
    process.env = { ...originalEnv, REACT_APP_OSS_S3_FORMS_BUCKET: "forms" };
    delete process.env.REACT_APP_OSS_S3_HOST;
    delete window._env_;
  });

  afterEach(() => {
    process.env = originalEnv;
    delete window._env_;
  });

  test.each([
    ["s3.example:8333", "https://s3.example:8333/forms"],
    ["https://s3.example:8333", "https://s3.example:8333/forms"],
    ["http://s3.example:8334", "http://s3.example:8334/forms"],
    ["http://s3.example:8334/", "http://s3.example:8334/forms"],
  ])("builds the path from host %s", (host, expected) => {
    process.env.REACT_APP_OSS_S3_HOST = host;
    expect(loadPath()).toBe(expected);
  });

  test("defaults to the production host over https", () => {
    expect(loadPath()).toBe("https://citz-foi-prod.objectstore.gov.bc.ca/forms");
  });

  test("prefers the runtime host from window._env_", () => {
    process.env.REACT_APP_OSS_S3_HOST = "s3.example:8333";
    window._env_ = { REACT_APP_OSS_S3_HOST: "http://local.example:8334" };
    expect(loadPath()).toBe("http://local.example:8334/forms");
  });
});
