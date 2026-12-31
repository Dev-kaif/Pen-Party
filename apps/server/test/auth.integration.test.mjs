import test, { before, after, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer } from "node:http";
import { randomUUID } from "node:crypto";

const WEB = "http://localhost:3000";
const PASSWORD = "local-test-password";
const inbox = [];
/** Stands in for Resend. */
const mailServer = createServer(async (request, response) => {
  let body = "";
  for await (const chunk of request) body += chunk;
  inbox.push({ ...JSON.parse(body), key: request.headers["idempotency-key"] });
  response.setHeader("content-type", "application/json").end('{"id":"1"}');
}).listen(0, "127.0.0.1");
await once(mailServer, "listening");
Object.assign(process.env, {
  RESEND_API_KEY: "re_test",
  EMAIL_FROM: "Pen Party <hello@example.test>",
  EMAIL_DAILY_LIMIT: "1000",
  RESEND_BASE_URL: `http://127.0.0.1:${mailServer.address().port}`,
  GOOGLE_CLIENT_ID: "google-id",
  GOOGLE_CLIENT_SECRET: "google-secret",
  CORS_ORIGINS: WEB,
});
// They read those settings when they load.
const { createApp } = await import("../dist/app.js");
const { client } = await import("@repo/db/client");
const { nameFromProfile } = await import(
  new URL("./names.js", import.meta.resolve("@repo/auth"))
);

let server;
let base;
const realFetch = globalThis.fetch;
/** Each caller has its own address, as the limits go by that. */
let nextIp = 1;
const newIp = () => `198.51.100.${nextIp++}`;

before(async () => {
  server = createApp().listen(0, "127.0.0.1");
  await once(server, "listening");
  base = `http://127.0.0.1:${server.address().port}/api/auth`;
});
beforeEach(async () => {
  inbox.length = 0;
  await client.emailRequest.deleteMany();
});
after(async () => {
  await client.user.deleteMany({
    where: { email: { endsWith: "@auth.example.test" } },
  });
  await client.emailRequest.deleteMany();
  server.close();
  mailServer.close();
  await client.$disconnect();
});

const address = (label = "a") => `${label}-${randomUUID()}@auth.example.test`;
const post = (path, body, { ip = newIp(), headers } = {}) =>
  fetch(`${base}/${path}`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      origin: WEB,
      "x-forwarded-for": ip,
      ...headers,
    },
    body: JSON.stringify(body),
  });
const signUp = (email, options = {}) =>
  post(
    "sign-up/email",
    { name: "Kaif", email, password: PASSWORD, ...options.body },
    options,
  );
const signIn = (email, password = PASSWORD) =>
  post("sign-in/email", { email, password });
/** Emails go out in the background. */
const mail = async (count = 1) => {
  for (let i = 0; i < 100 && inbox.length < count; i++)
    await new Promise((resolve) => setTimeout(resolve, 20));
  assert.equal(inbox.length, count);
  return inbox.at(-1);
};
const linkIn = ({ text }) => new URL(/http\S+/.exec(text)[0]);
const forgetLimits = () => client.emailRequest.deleteMany();
const isVerified = async (email) =>
  (await client.user.findUnique({ where: { email } })).emailVerified;

test("an account works once its email is confirmed", async () => {
  const email = address();
  const signup = await signUp(email, {
    body: { callbackURL: `${WEB}/join/AB12CD34`, name: "Kaif <b>Khan</b>" },
  });
  assert.equal(signup.status, 200);
  assert.equal(signup.headers.getSetCookie().length, 0);
  const sent = await mail();
  assert.deepEqual(sent.to, [email]);
  assert.ok(sent.key);
  // Nothing a visitor typed is in the email.
  assert.doesNotMatch(sent.html + sent.text + sent.subject, /Kaif|Khan/);
  const link = linkIn(sent);
  assert.equal(link.origin + link.pathname, `${WEB}/auth/verify`);
  assert.equal(link.searchParams.get("next"), "/join/AB12CD34");

  const early = await signIn(email);
  assert.equal(early.status, 403);
  assert.equal((await early.json()).code, "EMAIL_NOT_VERIFIED");
  assert.equal((await fetch(`${base}/verify-email?token=made-up`)).status, 401);
  const token = link.searchParams.get("token");
  const confirmed = await fetch(`${base}/verify-email?token=${token}`);
  assert.equal(confirmed.status, 200);
  assert.match(confirmed.headers.getSetCookie().join(), /session_token/);
  // The link does not log in a second time.
  const again = await fetch(`${base}/verify-email?token=${token}`);
  assert.equal(again.headers.getSetCookie().length, 0);
  assert.equal((await signIn(email)).status, 200);
});

test("links only lead to our own pages", async () => {
  await signUp(address(), { body: { callbackURL: "https://evil.example/x" } });
  assert.equal(inbox.length, 0);
  await signUp(address(), {
    body: { callbackURL: `${WEB}/join/a?x=https://evil.example` },
  });
  assert.equal(linkIn(await mail()).searchParams.get("next"), "/join/a");
});

test("a password can be reset once, and that ends every session", async () => {
  const email = address();
  await signUp(email);
  await mail();
  await client.user.update({ where: { email }, data: { emailVerified: true } });
  const login = await signIn(email);
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  await forgetLimits();
  assert.equal((await post("request-password-reset", { email })).status, 200);
  const link = linkIn(await mail(2));
  assert.equal(link.pathname, "/auth/reset");
  const token = link.searchParams.get("token");
  const reset = (newPassword) => post("reset-password", { token, newPassword });
  assert.equal((await reset("short")).status, 400);
  assert.equal((await reset("a-new-password")).status, 200);
  assert.equal((await reset("another-password")).status, 400);
  assert.equal((await signIn(email)).status, 401);
  assert.equal((await signIn(email, "a-new-password")).status, 200);
  const session = await fetch(`${base}/get-session`, { headers: { cookie } });
  assert.equal(await session.json(), null);
});

test("answers do not tell who has an account", async () => {
  const [known, unknown] = [address("known"), address("unknown")];
  await signUp(known);
  await mail();
  await client.user.update({
    where: { email: known },
    data: { emailVerified: true },
  });
  for (const [path, body] of [
    ["request-password-reset", {}],
    ["send-verification-email", {}],
    ["sign-up/email", { name: "Kaif", password: PASSWORD }],
  ]) {
    await forgetLimits();
    const [one, other] = await Promise.all(
      [known, unknown].map(async (email) => {
        const response = await post(path, { ...body, email });
        const answer = await response.json();
        const shape = answer.user ? Object.keys(answer.user).sort() : answer;
        return { status: response.status, shape };
      }),
    );
    assert.deepEqual(one, other, path);
    // A second time in a row is refused for both alike.
    for (const email of [known, unknown])
      assert.equal((await post(path, { ...body, email })).status, 429, path);
  }
  // The owner is told that the account is already there.
  assert.ok(inbox.some(({ subject }) => /already have/.test(subject)));
});

test("one inbox, one network and everyone together have a limit", async () => {
  const ask = (email, options) =>
    post("request-password-reset", { email }, options);
  const email = address("victim");
  // At the same moment, from different places, and with other spellings.
  const [local, domain] = email.split("@");
  const statuses = await Promise.all(
    [email, email.toUpperCase(), `${local}+1@${domain}`, `${local}+2@${domain}`]
      .map((spelling) => ask(spelling))
      .map(async (response) => (await response).status),
  );
  assert.deepEqual(statuses.sort(), [200, 429, 429, 429]);
  const refused = await ask(email);
  const { code, seconds } = await refused.json();
  assert.equal(code, "TOO_MANY_EMAILS");
  assert.ok(seconds > 50 && seconds <= 60);
  assert.equal(refused.headers.get("retry-after"), String(seconds));

  // Six a day, however far apart.
  const { recipient } = await client.emailRequest.findFirst();
  assert.doesNotMatch(recipient, /victim|@/);
  await client.emailRequest.createMany({
    data: [2, 3, 4, 5, 6].map((hours) => ({
      recipient,
      sender: "x",
      createdAt: new Date(Date.now() - hours * 3_600_000),
    })),
  });
  await client.emailRequest.updateMany({
    where: { sender: { not: "x" } },
    data: { createdAt: new Date(Date.now() - 120_000) },
  });
  assert.equal((await ask(email)).status, 429);

  // Forty an hour from one network, whatever the caller claims to be.
  await forgetLimits();
  const ip = newIp();
  await ask(address(), { ip });
  const { sender } = await client.emailRequest.findFirst();
  await client.emailRequest.createMany({
    data: Array.from({ length: 39 }, () => ({ recipient: "x", sender })),
  });
  const headers = { "x-client-ip": "203.0.113.9" };
  assert.equal((await ask(address(), { ip, headers })).status, 429);
  assert.equal((await ask(address())).status, 200);

  await client.emailRequest.createMany({
    data: Array.from({ length: 1000 }, (_, i) => ({
      recipient: `r${i}`,
      sender: `s${i}`,
    })),
  });
  assert.equal((await ask(address())).status, 429);
});

test("another spelling of the path does not go around the limits", async () => {
  const email = address();
  await post("request-password-reset", { email });
  for (const path of [
    "request-password-reset/",
    "/request-password-reset",
    "Request-Password-Reset",
    "request%2Dpassword-reset",
  ]) {
    const { status } = await post(path, { email });
    assert.ok([404, 429].includes(status), `${path} ${status}`);
  }
});

test("names cannot carry links or hidden characters", async () => {
  for (const name of [
    "Win at http://evil.example",
    "www.evil.example",
    "Visit evil.com now",
    "Kaif\u202Egnp",
    "Two\nlines",
    "null\0",
    "   ",
    "x".repeat(51),
  ]) {
    const response = await signUp(address(), { body: { name } });
    assert.equal(response.status, 400, name);
    assert.equal((await response.json()).code, "INVALID_NAME", name);
  }
  assert.equal(inbox.length, 0);
  for (const name of ["J.R. Smith", "St.John", "मोहम्मद कैफ़", "Zoë 👩‍🚀"])
    assert.equal((await signUp(address(), { body: { name } })).status, 200);
  const email = address();
  await signUp(email, { body: { image: "https://evil.example/track.png" } });
  assert.equal(
    (await client.user.findUnique({ where: { email } })).photo,
    null,
  );
  assert.equal(nameFromProfile("Buy at evil.com"), "New member");
  assert.equal(nameFromProfile(undefined), "New member");
  assert.equal(nameFromProfile(` ${"é".repeat(80)}`), "é".repeat(50));
});

/** Logs in with Google, which is replaced by what it would answer. */
async function google(profile, callbackURL = `${WEB}/Dashboard`) {
  const start = await post("sign-in/social", {
    provider: "google",
    callbackURL,
    errorCallbackURL: `${WEB}/auth?login=true`,
  });
  if (start.status !== 200) return { status: start.status };
  const url = new URL((await start.json()).url);
  assert.equal(url.host, "accounts.google.com");
  const cookie = start.headers
    .getSetCookie()
    .map((value) => value.split(";")[0])
    .join("; ");
  const part = (value) =>
    Buffer.from(JSON.stringify(value)).toString("base64url");
  globalThis.fetch = async (input, init) =>
    String(input?.url ?? input).startsWith("https://oauth2.googleapis.com/")
      ? Response.json({
          access_token: "secret-access",
          id_token: `${part({ alg: "RS256" })}.${part({ sub: randomUUID(), email_verified: true, name: "Zoya", ...profile })}.x`,
          token_type: "Bearer",
          expires_in: 3600,
        })
      : realFetch(input, init);
  try {
    const state = url.searchParams.get("state");
    const back = await realFetch(
      `${base}/callback/google?code=x&state=${encodeURIComponent(state)}`,
      { headers: { cookie }, redirect: "manual" },
    );
    return {
      to: new URL(back.headers.get("location")),
      loggedIn: /session_token=[^;]/.test(back.headers.getSetCookie().join()),
    };
  } finally {
    globalThis.fetch = realFetch;
  }
}

test("Google logs in, and joins an account only when both own the email", async () => {
  const features = await fetch(`${base.replace(/auth$/, "auth-features")}`);
  assert.deepEqual(await features.json(), { email: true, google: true });
  const email = address("google");
  const sub = randomUUID();
  const first = await google({ email, sub, picture: "https://x.test/a.png" });
  assert.ok(first.loggedIn);
  assert.equal(first.to.href, `${WEB}/Dashboard`);
  const user = await client.user.findUnique({
    where: { email },
    include: { accounts: true },
  });
  assert.deepEqual([user.name, user.emailVerified], ["Zoya", true]);
  assert.equal(user.accounts[0].accessToken, null);
  assert.equal(user.accounts[0].idToken, null);
  assert.ok((await google({ email, sub })).loggedIn);
  assert.equal(await client.user.count({ where: { email } }), 1);
  assert.equal((await google({ email }, "https://evil.example/")).status, 403);

  // A confirmed account with a password gets Google as a second way in.
  const both = address("both");
  await signUp(both);
  await client.user.update({
    where: { email: both },
    data: { emailVerified: true },
  });
  assert.ok((await google({ email: both })).loggedIn);
  assert.equal((await signIn(both)).status, 200);

  // One that Google itself has not confirmed does not count.
  const other = await google({ email: both, email_verified: false });
  assert.ok(!other.loggedIn);
});

test("signing up with someone else's address gives no way into their account", async () => {
  const email = address("owner");
  await signUp(email, { body: { password: "password-of-a-stranger" } });
  await mail();
  // The owner comes with Google, and is not put into the stranger's account.
  const blocked = await google({ email });
  assert.ok(!blocked.loggedIn);
  assert.equal(blocked.to.searchParams.get("error"), "account_not_linked");
  // Signing up leads to a new password rather than to confirming the old one.
  await forgetLimits();
  assert.equal((await signUp(email)).status, 200);
  const link = linkIn(await mail(2));
  assert.equal(link.pathname, "/auth/reset");
  const token = link.searchParams.get("token");
  await post("reset-password", { token, newPassword: "password-of-the-owner" });
  assert.ok(await isVerified(email));
  assert.equal((await signIn(email, "password-of-a-stranger")).status, 401);
  assert.equal((await signIn(email, "password-of-the-owner")).status, 200);
  assert.ok((await google({ email })).loggedIn);
});

/** Someone who is logged in, and what they ask about their account. */
async function member({ google = false, password = true } = {}) {
  const email = address();
  await signUp(email);
  await client.user.update({ where: { email }, data: { emailVerified: true } });
  const login = await signIn(email);
  const { id } = await client.user.findUnique({ where: { email } });
  if (google)
    await client.account.create({
      data: { userId: id, providerId: "google", accountId: randomUUID() },
    });
  if (!password)
    await client.account.deleteMany({
      where: { userId: id, providerId: "credential" },
    });
  const cookie = login.headers.getSetCookie()[0].split(";")[0];
  const ask = (path = "", method = "GET", body) =>
    fetch(`${base.replace(/auth$/, "account")}${path}`, {
      method,
      headers: {
        cookie,
        "content-type": "application/json",
        "x-forwarded-for": newIp(),
      },
      body: body && JSON.stringify(body),
    });
  const account = async () => (await (await ask()).json()).account;
  return { id, email, ask, account };
}

test("an account tells what it has, and no secrets", async () => {
  const { email, ask, account } = await member({ google: true });
  await signIn(email);
  const seen = await account();
  assert.equal(seen.email, email);
  assert.deepEqual([seen.hasPassword, seen.google], [true, true]);
  assert.deepEqual(
    seen.sessions.map(({ current }) => current),
    [true, false],
  );
  assert.doesNotMatch(JSON.stringify(seen), /token|\$2b\$/);
  assert.equal(
    (await fetch(`${base.replace(/auth$/, "account")}`)).status,
    401,
  );
  // One device, and never the one asking.
  const [here, there] = seen.sessions;
  await ask(`/sessions/${here.id}`, "DELETE");
  assert.equal((await account()).sessions.length, 2);
  await ask(`/sessions/${there.id}`, "DELETE");
  assert.equal((await account()).sessions.length, 1);
  await signIn(email);
  await ask("/sessions", "DELETE");
  assert.equal((await account()).sessions.length, 1);
});

test("nobody can log out the devices of someone else", async () => {
  const [a, b] = [await member(), await member()];
  const [session] = (await b.account()).sessions;
  await a.ask(`/sessions/${session.id}`, "DELETE");
  assert.equal((await b.ask()).status, 200);
});

test("Google stays until there is a password to log in with", async () => {
  const { email, ask, account } = await member({
    google: true,
    password: false,
  });
  const refused = await ask("/google/disconnect", "POST", {});
  assert.equal(refused.status, 409);
  assert.equal((await refused.json()).code, "PASSWORD_REQUIRED");
  const short = await ask("/google/disconnect", "POST", { newPassword: "1" });
  assert.equal(short.status, 400);
  assert.equal((await account()).google, true);
  const newPassword = "a-new-password";
  const done = await ask("/google/disconnect", "POST", { newPassword });
  assert.equal(done.status, 204);
  const { google, hasPassword } = await account();
  assert.deepEqual([google, hasPassword], [false, true]);
  assert.equal((await signIn(email, newPassword)).status, 200);
});

test("disconnecting Google never changes a password there is", async () => {
  const { email, ask } = await member({ google: true });
  await ask("/google/disconnect", "POST", { newPassword: "someone-elses" });
  assert.equal((await signIn(email)).status, 200);
  const again = await ask("/password", "POST", {
    newPassword: "someone-elses",
  });
  assert.equal(again.status, 409);
  assert.equal((await signIn(email)).status, 200);
});

test("deleting an account leaves what was drawn for others", async () => {
  const [owner, guest] = [await member(), await member()];
  const makeRoom = ({ id }, others = []) =>
    client.room.create({
      data: {
        name: "Room",
        adminId: id,
        members: {
          create: [
            { userId: id, role: "OWNER" },
            ...others.map((userId) => ({ userId, role: "EDITOR" })),
          ],
        },
        canvas: { create: {} },
      },
      include: { canvas: true },
    });
  const own = await makeRoom(guest);
  const joined = await makeRoom(owner, [guest.id]);
  const change = await client.canvasOperation.create({
    data: {
      operationId: randomUUID(),
      canvasId: joined.canvas.id,
      revision: 1,
      actorId: guest.id,
      kind: "create",
      payload: {},
    },
  });
  const wrong = await guest.ask("/delete", "POST", { password: "nope" });
  assert.equal((await wrong.json()).code, "WRONG_PASSWORD");
  const byEmail = await guest.ask("/delete", "POST", { email: guest.email });
  assert.equal(byEmail.status, 400);
  const done = await guest.ask("/delete", "POST", { password: PASSWORD });
  assert.equal(done.status, 204);
  assert.equal((await guest.ask()).status, 401);
  assert.equal(await client.user.count({ where: { id: guest.id } }), 0);
  assert.equal(await client.room.count({ where: { id: own.id } }), 0);
  const kept = await client.canvasOperation.findUnique({
    where: { id: change.id },
  });
  assert.equal(kept.actorId, null);
  await client.room.delete({ where: { id: joined.id } });
});

test("without a password, an account is deleted by its email", async () => {
  const { email, ask } = await member({ google: true, password: false });
  const wrong = await ask("/delete", "POST", { email: "a@b.test" });
  assert.equal((await wrong.json()).code, "WRONG_EMAIL");
  const done = await ask("/delete", "POST", { email: email.toUpperCase() });
  assert.equal(done.status, 204);
});
