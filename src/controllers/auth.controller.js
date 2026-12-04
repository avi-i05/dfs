import { pool } from "../db/index.js";
import ApiError from "../utils/apiError.js";
import { ApiResponse } from "../utils/apiResponse.js";
import {
    createTokenPair,
    validateJwtSecret,
    verifyRefreshToken,
} from "../utils/jwt.js";
import { hashPassword, verifyPassword } from "../utils/password.js";

const authCookieOptions = {
    httpOnly: true,
    secure: true,
    sameSite: "strict",
    path: "/",
};

function setAuthCookies(res, tokens) {
    return res
        .cookie("accessToken", tokens.accessToken, authCookieOptions)
        .cookie("refreshToken", tokens.refreshToken, authCookieOptions);
}

function clearAuthCookies(res) {
    return res
        .clearCookie("accessToken", authCookieOptions)
        .clearCookie("refreshToken", authCookieOptions);
}

async function persistRefreshToken(queryable, userId, refreshToken) {
    const result = await queryable.query(
        "UPDATE users SET refresh_token = $1 WHERE id = $2 RETURNING refresh_token",
        [refreshToken, userId]
    );

    if (result.rowCount !== 1 || result.rows[0]?.refresh_token !== refreshToken) {
        throw new ApiError(500, "Failed to persist refresh token");
    }
}

export async function signup(req, res) {
    const { email, password } = req.authCredentials;
    validateJwtSecret();

    const passwordHash = await hashPassword(password);
    const client = await pool.connect();
    let user;
    let tokens;
    try {
        await client.query("BEGIN");
        const result = await client.query(
            "INSERT INTO users (email, password_hash, refresh_token) VALUES ($1, $2, $3) RETURNING id, email",
            [email, passwordHash, null]
        );
        user = result.rows[0];
        tokens = createTokenPair(user);
        await persistRefreshToken(client, user.id, tokens.refreshToken);
        await client.query("COMMIT");
    } catch (error) {
        await client.query("ROLLBACK");
        if (error.code === "23505") {
            throw new ApiError(409, "An account with this email already exists");
        }
        throw error;
    } finally {
        client.release();
    }

    setAuthCookies(res, tokens)
        .status(201)
        .json(new ApiResponse(
            201,
            { user, accessToken: tokens.accessToken },
            "User created"
        ));
}

export async function signin(req, res) {
    const { email, password } = req.authCredentials;
    validateJwtSecret();

    const result = await pool.query(
        "SELECT id, email, password_hash FROM users WHERE email = $1",
        [email]
    );
    const user = result.rows[0];

    if (!user || !(await verifyPassword(password, user.password_hash))) {
        throw new ApiError(401, "Invalid email or password");
    }

    const tokens = createTokenPair(user);

    if(!tokens.accessToken || !tokens.refreshToken) {
        throw new ApiError(500, "Failed to create tokens");
    }

    await persistRefreshToken(pool, user.id, tokens.refreshToken);

    setAuthCookies(res, tokens)
        .status(200).json(new ApiResponse(
        200,
        {
            user: { id: user.id, email: user.email },
            accessToken: tokens.accessToken,
        },
        "Signed in"
    ));
}

export async function refreshTokenHandler(req, res) {
    validateJwtSecret();
    const presentedToken = req.cookies?.refreshToken;
    const claims = verifyRefreshToken(presentedToken);
    if (!claims) {
        throw new ApiError(401, "Invalid or expired refresh token");
    }

    const userResult = await pool.query(
        "SELECT id, email FROM users WHERE id = $1 AND refresh_token = $2",
        [claims.sub, presentedToken]
    );
    const user = userResult.rows[0];
    if (!user) {
        throw new ApiError(401, "Invalid or expired refresh token");
    }

    const tokens = createTokenPair(user);
    const updateResult = await pool.query(
        "UPDATE users SET refresh_token = $1 WHERE id = $2 AND refresh_token = $3 RETURNING refresh_token",
        [tokens.refreshToken, user.id, presentedToken]
    );
    if (updateResult.rowCount !== 1) {
        throw new ApiError(401, "Refresh token has already been used");
    }
    if (updateResult.rows[0]?.refresh_token !== tokens.refreshToken) {
        throw new ApiError(500, "Failed to rotate refresh token");
    }

    setAuthCookies(res, tokens)
        .status(200)
        .json(new ApiResponse(
            200,
            { user, accessToken: tokens.accessToken },
            "Tokens refreshed"
        ));
}

export async function signout(req, res) {
    const presentedToken = req.cookies?.refreshToken;
    const claims = verifyRefreshToken(presentedToken);

    if (claims) {
        await pool.query(
            "UPDATE users SET refresh_token = NULL WHERE id = $1 AND refresh_token = $2",
            [claims.sub, presentedToken]
        );
    }

    clearAuthCookies(res)
        .status(200)
        .json(new ApiResponse(200, null, "Signed out"));
}

