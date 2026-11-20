import jwt from "jsonwebtoken";

const BASE_URL = "http://localhost:8080";
const JWT_SECRET = process.env.JWT_SECRET || "MASC_SECRET_KEY_FOR_JWT_AUTHENTICATION_2026";

interface TestCase {
  name: string;
  expectedStatus: number;
  expectedCode: string;
  run: () => Promise<Response>;
}

async function runErrorSuite() {
  console.log("=================================================");
  console.log("MASC CENTRALIZED ERROR HANDLER VERIFICATION SUITE");
  console.log(`Target: ${BASE_URL}`);
  console.log("=================================================\n");

  // First, obtain valid user and admin tokens
  const userLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ moodleID: "30000003", password: "password123" }),
  });
  const userLoginData = await userLoginRes.json().catch(() => ({}));
  const userToken = userLoginData.token;

  const adminLoginRes = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ moodleID: "10000001", password: "password123" }),
  });
  const adminLoginData = await adminLoginRes.json().catch(() => ({}));
  const adminToken = adminLoginData.token;

  if (!userToken || !adminToken) {
    console.error("❌ Failed to obtain test tokens. Ensure backend is running and seeded.");
    process.exit(1);
  }

  // Create an expired token
  const expiredToken = jwt.sign(
    { userID: "60c72b2f9b1d8b2bad000001", exp: Math.floor(Date.now() / 1000) - 3600 },
    JWT_SECRET
  );

  const tests: TestCase[] = [
    {
      name: "1. Malformed JSON Body -> 400 MALFORMED_JSON",
      expectedStatus: 400,
      expectedCode: "MALFORMED_JSON",
      run: () =>
        fetch(`${BASE_URL}/auth/login`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: "{ moodleID: 10000001, invalid_json: ",
        }),
    },
    {
      name: "2. Invalid ObjectId CastError -> 400 INVALID_ID_FORMAT",
      expectedStatus: 400,
      expectedCode: "INVALID_ID_FORMAT",
      run: () =>
        fetch(`${BASE_URL}/events/not-a-valid-object-id/attended`, {
          method: "GET",
          headers: { Authorization: `Bearer ${adminToken}` },
        }),
    },
    {
      name: "3. Missing Token on Protected Route -> 401 UNAUTHORIZED / TOKEN_MISSING",
      expectedStatus: 401,
      expectedCode: "UNAUTHORIZED",
      run: () =>
        fetch(`${BASE_URL}/auth/check`, {
          method: "GET",
        }),
    },
    {
      name: "4. Expired JWT Token -> 401 TOKEN_EXPIRED",
      expectedStatus: 401,
      expectedCode: "TOKEN_EXPIRED",
      run: () =>
        fetch(`${BASE_URL}/auth/check`, {
          method: "GET",
          headers: { Authorization: `Bearer ${expiredToken}` },
        }),
    },
    {
      name: "5. Malformed / Tampered JWT Token -> 401 TOKEN_INVALID",
      expectedStatus: 401,
      expectedCode: "TOKEN_INVALID",
      run: () =>
        fetch(`${BASE_URL}/auth/check`, {
          method: "GET",
          headers: { Authorization: "Bearer this.is.a.completely.tampered.token" },
        }),
    },
    {
      name: "6. Role-Based Forbidden -> 403 FORBIDDEN (USER calling admin route)",
      expectedStatus: 403,
      expectedCode: "FORBIDDEN",
      run: () =>
        fetch(`${BASE_URL}/auth/find-members`, {
          method: "GET",
          headers: { Authorization: `Bearer ${userToken}` },
        }),
    },
    {
      name: "7. Unknown Route Catch-All -> 404 NOT_FOUND",
      expectedStatus: 404,
      expectedCode: "NOT_FOUND",
      run: () =>
        fetch(`${BASE_URL}/non-existent-api-route-xyz`, {
          method: "GET",
        }),
    },
    {
      name: "8. Duplicate Key Registration -> 409 DUPLICATE_KEY",
      expectedStatus: 409,
      expectedCode: "DUPLICATE_KEY",
      run: () =>
        fetch(`${BASE_URL}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moodleID: "10000001",
            name: "Duplicate User",
            password: "password123",
            year: "FE",
            division: "A",
            department: "COMP",
          }),
        }),
    },
    {
      name: "9. Schema Validation Error -> 422 VALIDATION_ERROR",
      expectedStatus: 422,
      expectedCode: "VALIDATION_ERROR",
      run: () =>
        fetch(`${BASE_URL}/auth/register`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            moodleID: "short",
            password: "123",
          }),
        }),
    },
  ];

  let passed = 0;
  let failed = 0;

  for (const test of tests) {
    try {
      const res = await test.run();
      const status = res.status;
      const data: any = await res.json().catch(() => ({}));

      const shapeOk =
        data.success === false &&
        typeof data.error === "object" &&
        data.error !== null &&
        typeof data.error.code === "string" &&
        typeof data.error.message === "string" &&
        typeof data.requestId === "string";

      const statusOk = status === test.expectedStatus;
      const codeOk = data.error?.code === test.expectedCode;

      // Leak check: ensure no stack traces or internal paths leaked in message
      const leakedInfo =
        /C:\\Users|node_modules|at [a-zA-Z0-9_]+\s+\(/i.test(data.error?.message || "");

      if (shapeOk && statusOk && codeOk && !leakedInfo) {
        console.log(`✅ [PASS] ${test.name}`);
        console.log(`         Status: ${status} | Code: ${data.error.code} | RequestId: ${data.requestId}`);
        console.log(`         Message: "${data.error.message}"\n`);
        passed++;
      } else {
        console.log(`❌ [FAIL] ${test.name}`);
        console.log(`         Expected: Status ${test.expectedStatus}, Code ${test.expectedCode}`);
        console.log(`         Got: Status ${status}, Code ${data.error?.code}, ShapeValid: ${shapeOk}, Leaked: ${leakedInfo}`);
        console.log(`         Response Body:`, JSON.stringify(data, null, 2), "\n");
        failed++;
      }
    } catch (err: any) {
      console.log(`❌ [ERROR] ${test.name}: ${err.message}\n`);
      failed++;
    }
  }

  console.log("=================================================");
  console.log(`RESULTS: ${passed} passed, ${failed} failed (${tests.length} total)`);
  console.log("=================================================");

  if (failed > 0) {
    process.exit(1);
  }
}

runErrorSuite();
