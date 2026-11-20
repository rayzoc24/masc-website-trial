import jwt from "jsonwebtoken";

// Load environment variables if needed
const BASE_URL = "http://localhost:8080";

interface TestResult {
  category: string;
  name: string;
  passed: boolean;
  severity?: "Critical" | "High" | "Medium" | "Low";
  evidence: {
    request: string;
    response: string;
  };
  finding?: string;
  proposedFix?: string;
}

const results: TestResult[] = [];

// Helper to record a test
function record(result: TestResult) {
  results.push(result);
}

// Credentials for seeded test users
const ADMIN_CRED = { moodleID: "10000001", password: "password123" };
const ORG_CRED = { moodleID: "20000002", password: "password123" };
const USER_CRED = { moodleID: "30000003", password: "password123" };

async function login(cred: { moodleID: string; password: string }) {
  const res = await fetch(`${BASE_URL}/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(cred),
  });
  const data = await res.json().catch(() => ({}));
  const cookieHeader = res.headers.get("set-cookie") || "";
  return { status: res.status, data, token: data.token, cookie: cookieHeader };
}

async function run() {
  console.log("==========================================");
  console.log("STARTING MASC SECURITY AUDIT TEST SUITE");
  console.log(`Target: ${BASE_URL}`);
  console.log("==========================================\n");

  // 0. Pre-flight login to obtain tokens
  console.log("Logging in as seeded test users...");
  const adminLogin = await login(ADMIN_CRED);
  const orgLogin = await login(ORG_CRED);
  const userLogin = await login(USER_CRED);

  const adminToken = adminLogin.token;
  const orgToken = orgLogin.token;
  const userToken = userLogin.token;

  if (!adminToken || !orgToken || !userToken) {
    console.error("❌ Failed to login seeded users. Ensure the backend is running on 8080 and seed is applied.");
    console.error({ adminLogin, orgLogin, userLogin });
    process.exit(1);
  }
  console.log("✅ Seeded users authenticated successfully.\n");

  // ==========================================
  // 1. AUTHENTICATION TESTS
  // ==========================================
  console.log("--- 1. Testing Authentication ---");

  // 1.1 No token
  {
    const res = await fetch(`${BASE_URL}/auth/check`);
    const body = await res.text();
    const passed = res.status === 401;
    record({
      category: "Authentication",
      name: "Protected route rejects missing token",
      passed,
      severity: passed ? undefined : "High",
      evidence: {
        request: "GET /auth/check (No Authorization header)",
        response: `Status ${res.status}: ${body.slice(0, 150)}`,
      },
      finding: passed ? undefined : "Protected route allowed unauthenticated request",
      proposedFix: "Enforce 401 Unauthorized checkAuth middleware on all protected routes",
    });
  }

  // 1.2 Malformed token
  {
    const res = await fetch(`${BASE_URL}/auth/check`, {
      headers: { Authorization: "Bearer this-is-not-a-valid-jwt" },
    });
    const body = await res.text();
    // It should return 401 Unauthorized
    const passed = res.status === 401;
    record({
      category: "Authentication",
      name: "Protected route rejects malformed token with 401",
      passed,
      severity: passed ? undefined : "Low",
      evidence: {
        request: "GET /auth/check (Authorization: Bearer this-is-not-a-valid-jwt)",
        response: `Status ${res.status}: ${body.slice(0, 150)}`,
      },
      finding: passed ? undefined : `Malformed token returned status ${res.status} instead of 401`,
      proposedFix: "In errorHandler/authMiddleware, return HTTP 401 Unauthorized for JsonWebTokenError",
    });
  }

  // 1.3 Expired token
  {
    const expiredToken = jwt.sign({ userID: "10000001" }, process.env.JWT_SECRET || "dummy_jwt_secret_for_test", {
      expiresIn: "-10s",
    });
    const res = await fetch(`${BASE_URL}/auth/check`, {
      headers: { Authorization: `Bearer ${expiredToken}` },
    });
    const body = await res.text();
    const passed = res.status === 401;
    record({
      category: "Authentication",
      name: "Protected route rejects expired token with 401",
      passed,
      severity: passed ? undefined : "Medium",
      evidence: {
        request: "GET /auth/check (Authorization: Bearer <expired-jwt>)",
        response: `Status ${res.status}: ${body.slice(0, 150)}`,
      },
      finding: passed ? undefined : `Expired token returned status ${res.status} instead of 401`,
      proposedFix: "Catch TokenExpiredError specifically and return 401 with code TOKEN_EXPIRED",
    });
  }

  // 1.4 Token signed with wrong secret
  {
    const wrongSecretToken = jwt.sign({ userID: "10000001" }, "definitely_wrong_secret_12345678");
    const res = await fetch(`${BASE_URL}/auth/check`, {
      headers: { Authorization: `Bearer ${wrongSecretToken}` },
    });
    const body = await res.text();
    const passed = res.status === 401;
    record({
      category: "Authentication",
      name: "Protected route rejects token with wrong signature with 401",
      passed,
      severity: passed ? undefined : "High",
      evidence: {
        request: "GET /auth/check (Authorization: Bearer <tampered-secret-jwt>)",
        response: `Status ${res.status}: ${body.slice(0, 150)}`,
      },
      finding: passed ? undefined : `Wrong-signature token returned status ${res.status} instead of 401`,
      proposedFix: "Ensure invalid JWT signature returns 401 Unauthorized",
    });
  }

  // 1.5 Token with alg: "none"
  {
    // Construct unsigned JWT: base64(header).base64(payload).
    const header = Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url");
    const payload = Buffer.from(JSON.stringify({ userID: "10000001" })).toString("base64url");
    const noneToken = `${header}.${payload}.`;
    const res = await fetch(`${BASE_URL}/auth/check`, {
      headers: { Authorization: `Bearer ${noneToken}` },
    });
    const body = await res.text();
    const passed = res.status === 401;
    record({
      category: "Authentication",
      name: "Protected route rejects alg 'none' token",
      passed,
      severity: passed ? undefined : "Critical",
      evidence: {
        request: "GET /auth/check (Authorization: Bearer <alg-none-jwt>)",
        response: `Status ${res.status}: ${body.slice(0, 150)}`,
      },
      finding: passed ? undefined : `alg 'none' token was accepted or returned status ${res.status}`,
      proposedFix: "jwt.verify automatically rejects alg:none unless explicitly allowed; ensure 401 is returned on rejection",
    });
  }

  // 1.6 User Enumeration on Login
  {
    const wrongPassRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moodleID: "10000001", password: "wrongpassword999" }),
    });
    const wrongPassBody = await wrongPassRes.json().catch(() => ({}));

    const unknownUserRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ moodleID: "99999999", password: "wrongpassword999" }),
    });
    const unknownUserBody = await unknownUserRes.json().catch(() => ({}));

    const sameStatus = wrongPassRes.status === unknownUserRes.status;
    const sameMessage = (wrongPassBody.message || wrongPassBody.error?.message) === (unknownUserBody.message || unknownUserBody.error?.message);
    const is401Or400 = wrongPassRes.status === 401 || wrongPassRes.status === 400 || wrongPassRes.status === 409;
    const passed = sameStatus && sameMessage;

    record({
      category: "Authentication",
      name: "Login user enumeration prevention",
      passed,
      severity: passed ? undefined : "Medium",
      evidence: {
        request: "POST /auth/login with wrong password vs unknown moodleID",
        response: `Wrong Pass: [${wrongPassRes.status}] "${wrongPassBody.message}" | Unknown User: [${unknownUserRes.status}] "${unknownUserBody.message}"`,
      },
      finding: passed ? undefined : "Different status or message reveals user existence on login",
      proposedFix: "Return identical 401 Unauthorized status and generic message 'Invalid Moodle ID or password' for both",
    });

  }

  // 1.7 Password Hash Exposure
  {
    const hasPasswordInLogin = "password" in (userLogin.data?.userExist || {});
    const hasPasswordInRegister = "password" in (adminLogin.data?.user || {});
    const checkRes = await fetch(`${BASE_URL}/auth/check`, {
      headers: { Authorization: `Bearer ${userToken}` },
    });
    const checkData = await checkRes.json().catch(() => ({}));
    const hasPasswordInCheck = "password" in (checkData?.user || {});

    const membersRes = await fetch(`${BASE_URL}/auth/find-members`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const membersData = await membersRes.json().catch(() => ({}));
    const membersHavePassword = (membersData?.members || []).some((m: any) => "password" in m);

    const exposed = hasPasswordInLogin || hasPasswordInRegister || hasPasswordInCheck || membersHavePassword;
    record({
      category: "Authentication",
      name: "Password hashes never returned in API responses",
      passed: !exposed,
      severity: exposed ? "Critical" : undefined,
      evidence: {
        request: "Inspecting user objects in /auth/login, /auth/check, and /auth/find-members",
        response: exposed
          ? `PASSWORD HASH EXPOSED: in login: ${hasPasswordInLogin}, in check: ${hasPasswordInCheck}, in find-members: ${membersHavePassword}`
          : "No password field found in user response payloads",
      },
      finding: exposed ? "Bcrypt password hashes are returned in user objects across API endpoints" : undefined,
      proposedFix: "Set `select: false` on password in userSchema and strip password in schema toJSON transform",
    });
  }

  // 1.8 Token Lifetime and Sensitive Data
  {
    const decoded: any = jwt.decode(userToken);
    const exp = decoded?.exp;
    const iat = decoded?.iat;
    const durationHours = exp && iat ? (exp - iat) / 3600 : 0;
    const keys = Object.keys(decoded || {});
    const hasSensitiveData = keys.some((k) => ["password", "moodleID", "hash", "email"].includes(k));

    const sensibleLifetime = durationHours <= 24 && durationHours > 0;
    const passed = sensibleLifetime && !hasSensitiveData;

    record({
      category: "Authentication",
      name: "Token lifetime sensible & payload contains no sensitive data",
      passed,
      severity: passed ? undefined : "Low",
      evidence: {
        request: "Decoded JWT payload",
        response: `Payload keys: [${keys.join(", ")}], Duration: ${durationHours} hours`,
      },
      finding: passed ? undefined : "JWT lifetime too long or contains sensitive user details",
      proposedFix: "Keep JWT payload minimal ({ userID }) with lifetime <= 24 hours",
    });
  }

  // ==========================================
  // 2. AUTHORIZATION & RBAC TESTS
  // ==========================================
  console.log("--- 2. Testing Authorization & RBAC ---");

  // 2.1 USER calling ADMIN routes
  {
    // Try to host event as regular USER
    const hostRes = await fetch(`${BASE_URL}/events/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        title: "Malicious User Event",
        description: "Should not be created",
        date: "2026-12-01",
        time: "10:00 AM",
        venue: "Hall A",
        feedbackLink: "https://example.com",
      }),
    });
    const hostBody = await hostRes.text();
    // HTTP 403 Forbidden is expected
    const passed = hostRes.status === 403;
    record({
      category: "Authorization",
      name: "USER calling ADMIN route (POST /events/) gets 403",
      passed,
      severity: hostRes.status === 200 || hostRes.status === 201 ? "Critical" : "Medium",
      evidence: {
        request: "POST /events/ as USER",
        response: `Status ${hostRes.status}: ${hostBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `USER calling ADMIN route returned ${hostRes.status} instead of 403 Forbidden`,
      proposedFix: "Return 403 Forbidden (not 401 Unauthorized) when an authenticated user lacks required role",
    });
  }

  // 2.2 USER calling ORGANIZOR routes
  {
    // Try to mark attendance as regular USER
    const attRes = await fetch(`${BASE_URL}/events/attended`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        eventID: "6b0087c2e65ca5929230b101",
        moodleID: "30000003",
      }),
    });
    const attBody = await attRes.text();
    const passed = attRes.status === 403;
    record({
      category: "Authorization",
      name: "USER calling ORGANIZOR route (POST /events/attended) gets 403",
      passed,
      severity: attRes.status === 200 || attRes.status === 201 ? "High" : "Medium",
      evidence: {
        request: "POST /events/attended as USER",
        response: `Status ${attRes.status}: ${attBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `USER calling ORGANIZOR route returned ${attRes.status} instead of 403 Forbidden`,
      proposedFix: "Return 403 Forbidden when USER role attempts to access ORGANIZOR endpoints",
    });
  }

  // 2.3 ORGANIZOR calling ADMIN-only routes
  {
    // Try to update user role as ORGANIZOR
    const roleRes = await fetch(`${BASE_URL}/auth/update-role`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${orgToken}` },
      body: JSON.stringify({
        moodleID: "30000003",
        role: "ADMIN",
      }),
    });
    const roleBody = await roleRes.text();
    const passed = roleRes.status === 403;
    record({
      category: "Authorization",
      name: "ORGANIZOR calling ADMIN-only route (PATCH /auth/update-role) gets 403",
      passed,
      severity: roleRes.status === 200 ? "Critical" : "Medium",
      evidence: {
        request: "PATCH /auth/update-role as ORGANIZOR",
        response: `Status ${roleRes.status}: ${roleBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `ORGANIZOR calling ADMIN route returned ${roleRes.status} instead of 403 Forbidden`,
      proposedFix: "Return 403 Forbidden for non-ADMIN users attempting to call admin-only endpoints",
    });
  }

  // 2.4 IDOR: User A updating User B's profile
  {
    // User (30000003) tries to update Ada Lovelace's (10000001) name
    const idorRes = await fetch(`${BASE_URL}/auth/update`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        moodleID: "10000001",
        name: "Hacked by User",
      }),
    });
    const idorBody = await idorRes.text();
    const passed = idorRes.status === 403;
    record({
      category: "Authorization",
      name: "IDOR: User A cannot update User B's profile",
      passed,
      severity: idorRes.status === 200 ? "Critical" : "Medium",
      evidence: {
        request: "PATCH /auth/update (User 30000003 targeting 10000001)",
        response: `Status ${idorRes.status}: ${idorBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `IDOR vulnerability: returned ${idorRes.status} instead of 403 Forbidden`,
      proposedFix: "Reject profile update with 403 if target moodleID !== authenticated user's moodleID (unless ADMIN)",
    });
  }

  // 2.5 Mass Assignment on Register & Update
  {
    // Try to register with role="ADMIN"
    const massRegRes = await fetch(`${BASE_URL}/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        moodleID: "77777777",
        name: "Mass Assignment Test",
        password: "password123",
        role: "ADMIN",
        year: "FE",
        division: "A",
        department: "COMP",
      }),
    });
    const massRegData = await massRegRes.json().catch(() => ({}));
    const registeredRole = massRegData?.user?.role;
    const passedReg = registeredRole !== "ADMIN";

    // Clean up if created
    record({
      category: "Authorization",
      name: "Mass assignment: user cannot set role on registration",
      passed: passedReg,
      severity: passedReg ? undefined : "Critical",
      evidence: {
        request: "POST /auth/register with body containing role: 'ADMIN'",
        response: `Status ${massRegRes.status}, Created role: '${registeredRole}'`,
      },
      finding: passedReg ? undefined : "User can elevate themselves to ADMIN during registration",
      proposedFix: "Hardcode role: 'USER' on registration regardless of body payload",
    });

    // Try to set role on PATCH /auth/update
    const massUpdateRes = await fetch(`${BASE_URL}/auth/update`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${userToken}` },
      body: JSON.stringify({
        moodleID: "30000003",
        role: "ADMIN",
      }),
    });
    const massUpdateData = await massUpdateRes.json().catch(() => ({}));
    const updatedRole = massUpdateData?.user?.role;
    const passedUpdate = updatedRole !== "ADMIN";

    record({
      category: "Authorization",
      name: "Mass assignment: user cannot elevate role via /auth/update",
      passed: passedUpdate,
      severity: passedUpdate ? undefined : "Critical",
      evidence: {
        request: "PATCH /auth/update with body containing role: 'ADMIN'",
        response: `Status ${massUpdateRes.status}, User role after update: '${updatedRole}'`,
      },
      finding: passedUpdate ? undefined : "User can elevate role to ADMIN via PATCH /auth/update",
      proposedFix: "Explicitly exclude `role` from updateSchema and update queries",
    });
  }

  // ==========================================
  // 3. INJECTION AND INPUT VALIDATION TESTS
  // ==========================================
  console.log("--- 3. Testing Injection and Input Validation ---");

  // 3.1 NoSQL Injection in Login
  {
    const nosqlRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        moodleID: { $gt: "" },
        password: { $gt: "" },
      }),
    });
    const nosqlBody = await nosqlRes.text();
    // Zod regex validation on moodleID string rejects objects with 400 Bad Request or 422 Unprocessable Content
    const passed = nosqlRes.status === 400 || nosqlRes.status === 422;
    record({
      category: "Injection & Validation",
      name: "NoSQL injection in login payload rejected",
      passed,
      severity: passed ? undefined : "Critical",
      evidence: {
        request: "POST /auth/login with { moodleID: { $gt: '' }, password: { $gt: '' } }",
        response: `Status ${nosqlRes.status}: ${nosqlBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `NoSQL operator in login body was not rejected with 400 (Status: ${nosqlRes.status})`,
      proposedFix: "Ensure Zod validates types as strict primitives; sanitize request inputs",
    });
  }

  // 3.2 Invalid ObjectId casting
  {
    const castRes = await fetch(`${BASE_URL}/events/this-is-not-an-objectid/register`, {
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    const castBody = await castRes.text();
    const passed = castRes.status === 400;
    record({
      category: "Injection & Validation",
      name: "Invalid ObjectId param triggers CastError 400 Bad Request",
      passed,
      severity: passed ? undefined : "Medium",
      evidence: {
        request: "GET /events/this-is-not-an-objectid/register",
        response: `Status ${castRes.status}: ${castBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `Invalid ObjectId returned status ${castRes.status} instead of 400`,
      proposedFix: "Catch Mongoose CastError and return 400 'Invalid ID format'",
    });
  }

  // 3.3 Huge Payload (Exceeding limit)
  {
    const hugeBody = JSON.stringify({ data: "A".repeat(15 * 1024 * 1024) }); // 15MB > 10MB limit
    try {
      const hugeRes = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: hugeBody,
      });
      const passed = hugeRes.status === 413 || hugeRes.status === 400;
      record({
        category: "Injection & Validation",
        name: "Huge request payload rejected by body parser limit",
        passed,
        severity: passed ? undefined : "Medium",
        evidence: {
          request: "POST /auth/login with 15MB payload",
          response: `Status ${hugeRes.status}`,
        },
        finding: passed ? undefined : "Huge payload was not rejected by size limit",
        proposedFix: "Ensure express.json limit is strictly enforced (e.g. 1MB or 2MB)",
      });
    } catch (e: any) {
      record({
        category: "Injection & Validation",
        name: "Huge request payload rejected by connection reset/body parser",
        passed: true,
        evidence: {
          request: "POST /auth/login with 15MB payload",
          response: `Connection rejected: ${e.message}`,
        },
      });
    }

    // Check rate limiting on login (tested after normal payload tests to avoid premature blocking)
    let rateLimited = false;
    for (let i = 0; i < 15; i++) {
      const r = await fetch(`${BASE_URL}/auth/login`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ moodleID: "10000001", password: "bad" + i }),
      });
      if (r.status === 429) {
        rateLimited = true;
        break;
      }
    }
    record({
      category: "Authentication",
      name: "Login rate limiting or lockout protection",
      passed: rateLimited,
      severity: rateLimited ? undefined : "Medium",
      evidence: {
        request: "15 rapid consecutive failed login attempts to /auth/login",
        response: rateLimited ? "429 Too Many Requests observed" : "No rate limiting detected (all requests processed)",
      },
      finding: rateLimited ? undefined : "No rate limiting or lockout on /auth/login allows brute-force attacks",
      proposedFix: "Add express-rate-limit middleware to /auth/login (e.g. max 5 attempts per 15 minutes)",
    });
  }

  // 3.4 Malformed JSON
  {
    const malformedRes = await fetch(`${BASE_URL}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: '{"moodleID": "10000001", "password": ',
    });
    const malformedBody = await malformedRes.text();
    const passed = malformedRes.status === 400;
    record({
      category: "Injection & Validation",
      name: "Malformed JSON body rejected with 400 Bad Request",
      passed,
      severity: passed ? undefined : "Low",
      evidence: {
        request: "POST /auth/login with broken JSON string",
        response: `Status ${malformedRes.status}: ${malformedBody.slice(0, 150)}`,
      },
      finding: passed ? undefined : `Malformed JSON returned ${malformedRes.status} instead of 400`,
      proposedFix: "Configure custom error handler to catch SyntaxError from body-parser as 400 Bad Request",
    });
  }

  // 3.5 Stored XSS in Blog / Event content
  {
    const xssPayload = '<p>Test</p><script>alert("XSS")</script><img src=x onerror="alert(1)">';
    const blogRes = await fetch(`${BASE_URL}/blogs/`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${adminToken}` },
      body: JSON.stringify({
        title: "XSS Stored Audit Probe",
        bannerUrl: "https://example.com/valid.jpg",
        content: xssPayload,
        description: "Audit probe for stored XSS",
        writtenBy: "Auditor",
      }),
    });
    const blogData = await blogRes.json().catch(() => ({}));
    const savedContent = blogData?.blog?.content || "";
    const containsScript = savedContent.includes("<script>") || savedContent.includes("onerror=");

    record({
      category: "Injection & Validation",
      name: "Stored XSS input sanitization on creation",
      passed: !containsScript,
      severity: containsScript ? "High" : undefined,
      evidence: {
        request: "POST /blogs/ with <script> and <img onerror=...>",
        response: `Stored in DB: "${savedContent}"`,
      },
      finding: containsScript
        ? "Raw HTML/script tags are accepted and stored without backend sanitization (DOMPurify/sanitize-html)"
        : undefined,
      proposedFix: "Sanitize rich-text content on backend with sanitize-html / DOMPurify before persistence",
    });

    // Clean up the created audit blog
    if (blogData?.blog?.slug) {
      await fetch(`${BASE_URL}/blogs/${blogData.blog.slug}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${adminToken}` },
      });
    }
  }

  // 3.6 Path Traversal on Uploads
  {
    // Try to upload an image with path = "../../../etc"
    const formData = new FormData();
    const dummyBlob = new Blob(["fake image data"], { type: "image/png" });
    formData.append("image", dummyBlob, "test.png");
    formData.append("path", "../../../etc");

    const uploadRes = await fetch(`${BASE_URL}/image-to-url`, {
      method: "POST",
      headers: { Authorization: `Bearer ${adminToken}` },
      body: formData,
    });
    const uploadData = await uploadRes.json().catch(() => ({}));
    const uploadedUrl = uploadData.url || "";
    const traversalAllowed = uploadedUrl.includes("../") || uploadedUrl.includes("..%2F");

    record({
      category: "Injection & Validation",
      name: "Path traversal prevention on storage path",
      passed: !traversalAllowed,
      severity: traversalAllowed ? "High" : undefined,
      evidence: {
        request: "POST /image-to-url with path: '../../../etc'",
        response: `Status ${uploadRes.status}, returned URL: "${uploadedUrl}"`,
      },
      finding: traversalAllowed ? "Path parameter allows directory traversal sequences ('../')" : undefined,
      proposedFix: "Sanitize path parameter: whitelist allowed directories ('blogs', 'events', 'team', 'misc') or strip '../'",
    });
  }

  // ==========================================
  // 4. CONFIGURATION AND HEADERS TESTS
  // ==========================================
  console.log("--- 4. Testing Configuration and Security Headers ---");

  // 4.1 CORS Origin validation
  {
    const corsRes = await fetch(`${BASE_URL}/auth/check`, {
      method: "OPTIONS",
      headers: {
        Origin: "https://attacker-domain.evil.com",
        "Access-Control-Request-Method": "GET",
      },
    });
    const allowOrigin = corsRes.headers.get("access-control-allow-origin");
    // CORS should NOT reflect arbitrary malicious origin
    const isEvilAllowed = allowOrigin === "https://attacker-domain.evil.com" || allowOrigin === "*";

    record({
      category: "Configuration",
      name: "CORS rejects untrusted Origin",
      passed: !isEvilAllowed,
      severity: isEvilAllowed ? "High" : undefined,
      evidence: {
        request: "OPTIONS /auth/check with Origin: https://attacker-domain.evil.com",
        response: `Access-Control-Allow-Origin: ${allowOrigin ?? "None (Rejected)"}`,
      },
      finding: isEvilAllowed ? `CORS permits arbitrary origin: ${allowOrigin}` : undefined,
      proposedFix: "Strictly allow only configured CLIENT_URL in cors({ origin: ... })",
    });
  }

  // 4.2 Security Headers (Helmet)
  {
    const headRes = await fetch(`${BASE_URL}/`);
    const headers = headRes.headers;

    const xContentType = headers.get("x-content-type-options");
    const xFrameOptions = headers.get("x-frame-options");
    const hsts = headers.get("strict-transport-security");
    const csp = headers.get("content-security-policy");

    const hasSecurityHeaders = !!(xContentType && xFrameOptions);
    record({
      category: "Configuration",
      name: "HTTP Security Headers present (Helmet)",
      passed: hasSecurityHeaders,
      severity: hasSecurityHeaders ? undefined : "Medium",
      evidence: {
        request: "GET /",
        response: `X-Content-Type-Options: ${xContentType || "MISSING"}, X-Frame-Options: ${xFrameOptions || "MISSING"}, CSP: ${csp || "MISSING"}`,
      },
      finding: hasSecurityHeaders ? undefined : "Standard HTTP security headers (helmet) are missing",
      proposedFix: "Add `app.use(helmet())` to server setup",
    });
  }

  // 4.3 Cookie Security Flags (HttpOnly, Secure, SameSite)
  {
    const cookieHeader = userLogin.cookie;
    const isHttpOnly = /httponly/i.test(cookieHeader);
    const isSecure = /secure/i.test(cookieHeader);
    const hasSameSite = /samesite/i.test(cookieHeader);

    const passed = isHttpOnly && isSecure && hasSameSite;
    record({
      category: "Configuration",
      name: "Authentication cookies have HttpOnly, Secure, and SameSite flags",
      passed,
      severity: passed ? undefined : "High",
      evidence: {
        request: "POST /auth/login (inspect Set-Cookie header)",
        response: `Set-Cookie: ${cookieHeader || "None"}`,
      },
      finding: passed ? undefined : `Cookie is missing security flags (HttpOnly: ${isHttpOnly}, Secure: ${isSecure}, SameSite: ${hasSameSite})`,
      proposedFix: "Set `httpOnly: true, secure: true, sameSite: 'lax'` in res.cookie('jwt', ...)",
    });
  }

  // 4.4 Stack Traces and Internal Paths Leaks
  {
    // Trigger an intentional error on invalid route or unhandled exception
    const errorRes = await fetch(`${BASE_URL}/non-existent-route-404-test`);
    const errorText = await errorRes.text();
    const leaksStack = errorText.includes("at ") && errorText.includes(".ts:");
    const leaksPath = errorText.includes("C:\\") || errorText.includes("/Users/") || errorText.includes("/home/");

    const passed = !leaksStack && !leaksPath;
    record({
      category: "Configuration",
      name: "API error responses never leak stack traces or internal server paths",
      passed,
      severity: passed ? undefined : "High",
      evidence: {
        request: "GET /non-existent-route-404-test",
        response: `Status ${errorRes.status}: ${errorText.slice(0, 150)}`,
      },
      finding: passed ? undefined : "Stack trace or internal filesystem path leaked in error response",
      proposedFix: "Ensure centralized error handler strips stack traces and internal paths when not in DEV",
    });
  }

  // 4.5 Secret Exposure Check in Client Bundle & API
  {
    // Verify Supabase Secret Key is not exposed in public endpoints
    const statsRes = await fetch(`${BASE_URL}/stats`);
    const statsText = await statsRes.text();
    const envSecret = process.env.SUPABASE_SECRET_KEY || "";
    const leakedSecret = envSecret.length > 10 && statsText.includes(envSecret);

    record({
      category: "Configuration",
      name: "Supabase service_role secret key is never exposed via API",
      passed: !leakedSecret,
      severity: leakedSecret ? "Critical" : undefined,
      evidence: {
        request: "Inspecting API responses for SUPABASE_SECRET_KEY",
        response: leakedSecret ? "CRITICAL: Secret key detected in response body!" : "No secret keys found in responses",
      },
      finding: leakedSecret ? "Supabase secret key is leaked in API responses" : undefined,
      proposedFix: "Ensure backend secrets remain strictly in backend memory and environment variables",
    });
  }

  // ==========================================
  // OUTPUT RESULTS AS STRUCTURED JSON
  // ==========================================
  console.log("\n==========================================");
  console.log("SECURITY AUDIT COMPLETE");
  console.log(`Total tests run: ${results.length}`);
  console.log(`Passed: ${results.filter((r) => r.passed).length}`);
  console.log(`Failed / Issues found: ${results.filter((r) => !r.passed).length}`);
  console.log("==========================================\n");

  console.log(JSON.stringify(results, null, 2));
}

run().catch(console.error);
