import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import test from "node:test";

const testDatabaseUrl = process.env.TEST_DATABASE_URL;

test("signin, refresh rotation, and logout keep one refresh token stored", {
    skip: !testDatabaseUrl,
}, async () => {
    process.env.DATABASE_URL = testDatabaseUrl;
    process.env.JWT_SECRET ??= randomUUID();

    const [
        { pool, default: connectDB },
        { refreshTokenHandler, signin, signout },
        { hashPassword },
    ] = await Promise.all([
        import("../src/db/index.js"),
        import("../src/controllers/auth.controller.js"),
        import("../src/utils/password.js"),
    ]);

    let userId;
    try {
        await connectDB();
        const email = `signin-concurrency-${randomUUID()}@example.test`;
        const passwordHash = await hashPassword("test-password-123");
        const inserted = await pool.query(
            "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
            [email, passwordHash]
        );
        userId = inserted.rows[0].id;

        function createResponse() {
            return {
                cookies: {},
                cookie(name, value) {
                    this.cookies[name] = value;
                    return this;
                },
                status(statusCode) {
                    this.statusCode = statusCode;
                    return this;
                },
                json(body) {
                    this.body = body;
                    return this;
                },
                clearCookie(name) {
                    this.clearedCookies ??= [];
                    this.clearedCookies.push(name);
                    return this;
                },
            };
        }

        const responses = [createResponse(), createResponse()];
        await Promise.all(responses.map((response) => signin(
            { authCredentials: { email, password: "test-password-123" } },
            response
        )));

        const stored = await pool.query(
            "SELECT refresh_token FROM users WHERE id = $1",
            [userId]
        );
        assert.equal(stored.rowCount, 1);
        const issuedTokens = responses.map((response) => {
            assert.equal(response.statusCode, 200);
            assert.equal(response.body.data.refreshToken, undefined);
            return response.cookies.refreshToken;
        });

        assert.ok(issuedTokens.includes(stored.rows[0].refresh_token));

        const previousToken = stored.rows[0].refresh_token;
        const refreshResponses = [createResponse(), createResponse()];
        const refreshResults = await Promise.allSettled(refreshResponses.map(
            (response) => refreshTokenHandler(
                { cookies: { refreshToken: previousToken } },
                response
            )
        ));
        assert.equal(
            refreshResults.filter((result) => result.status === "fulfilled").length,
            1
        );
        assert.equal(
            refreshResults.filter((result) => result.status === "rejected").length,
            1
        );
        const rejectedRefresh = refreshResults.find(
            (result) => result.status === "rejected"
        );
        assert.equal(rejectedRefresh.reason.statusCode, 401);

        const refreshedIndex = refreshResults.findIndex(
            (result) => result.status === "fulfilled"
        );
        const refreshedResponse = refreshResponses[refreshedIndex];
        assert.equal(refreshedResponse.statusCode, 200);
        assert.equal(refreshedResponse.body.data.refreshToken, undefined);
        const refreshedToken = refreshedResponse.cookies.refreshToken;
        assert.notEqual(refreshedToken, previousToken);

        const rotated = await pool.query(
            "SELECT refresh_token FROM users WHERE id = $1",
            [userId]
        );
        assert.equal(rotated.rows[0].refresh_token, refreshedToken);

        const logoutResponse = createResponse();
        await signout(
            { cookies: { refreshToken: refreshedToken } },
            logoutResponse
        );
        assert.equal(logoutResponse.statusCode, 200);
        assert.deepEqual(logoutResponse.clearedCookies, ["accessToken", "refreshToken"]);

        const loggedOut = await pool.query(
            "SELECT refresh_token FROM users WHERE id = $1",
            [userId]
        );
        assert.equal(loggedOut.rows[0].refresh_token, null);
    } finally {
        try {
            if (userId) {
                await pool.query("DELETE FROM users WHERE id = $1", [userId]);
            }
        } finally {
            await pool.end();
        }
    }
});
