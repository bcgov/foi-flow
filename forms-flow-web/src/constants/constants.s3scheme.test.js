// OSS_S3_BUCKET_FULL_PATH uses REACT_APP_OSS_S3_SCHEME, defaulting to https.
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
    process.env = {
      ...originalEnv,
      REACT_APP_OSS_S3_HOST: "s3.example:8333",
      REACT_APP_OSS_S3_FORMS_BUCKET: "forms",
    };
    delete process.env.REACT_APP_OSS_S3_SCHEME;
    delete window._env_;
  });

  afterEach(() => {
    process.env = originalEnv;
    delete window._env_;
  });

  test("defaults to https when no scheme is set", () => {
    expect(loadPath()).toBe("https://s3.example:8333/forms");
  });

  test("defaults to https when the scheme is empty", () => {
    process.env.REACT_APP_OSS_S3_SCHEME = "";
    expect(loadPath()).toBe("https://s3.example:8333/forms");
  });

  test("uses the build-time scheme", () => {
    process.env.REACT_APP_OSS_S3_SCHEME = "http";
    expect(loadPath()).toBe("http://s3.example:8333/forms");
  });

  test("prefers the runtime scheme from window._env_", () => {
    process.env.REACT_APP_OSS_S3_SCHEME = "https";
    window._env_ = { REACT_APP_OSS_S3_SCHEME: "http" };
    expect(loadPath()).toBe("http://s3.example:8333/forms");
  });
});
