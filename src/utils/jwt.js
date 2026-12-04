import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";

const ACCESS_TOKEN_TTL = 15 * 60;
const REFRESH_TOKEN_TTL = 7 * 24 * 60 * 60;

function getJwtSecret() {
    const secret = process.env.JWT_SECRET;
    if (!secret) {
        throw new Error("JWT_SECRET must be set in the environment");
    }
    return secret;
}

function signToken(user, secret, tokenType, expiresIn) {
    const issuedAt = Math.floor(Date.now() / 1000);
    const header = Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" }))
        .toString("base64url");
    const payload = Buffer.from(JSON.stringify({
        sub: String(user.id),
        email: user.email,
        tokenType,
        jti: randomUUID(),
        iat: issuedAt,
        exp: issuedAt + expiresIn,
    })).toString("base64url");
    const content = `${header}.${payload}`;
    const signature = createHmac("sha256", secret)
        .update(content)
        .digest("base64url");

    return `${content}.${signature}`;
}

export function validateJwtSecret() {
    getJwtSecret();
}

export function createTokenPair(user) {
    const secret = getJwtSecret();
    const accessSecret = createHmac("sha256", secret)
        .update("dfs-server:access-token")
        .digest();
    const refreshSecret = createHmac("sha256", secret)
        .update("dfs-server:refresh-token")
        .digest();

    return {
        accessToken: signToken(user, accessSecret, "access", ACCESS_TOKEN_TTL),
        refreshToken: signToken(user, refreshSecret, "refresh", REFRESH_TOKEN_TTL),
    };
}

export function verifyRefreshToken(token) {
    if (typeof token !== "string" || token.length > 4096) {
        return null;
    }

    const parts = token.split(".");
    if (parts.length !== 3 || parts.some((part) => !/^[A-Za-z0-9_-]+$/.test(part))) {
        return null;
    }

    let header;
    let payload;
    try {
        header = JSON.parse(Buffer.from(parts[0], "base64url").toString("utf8"));
        payload = JSON.parse(Buffer.from(parts[1], "base64url").toString("utf8"));
    } catch {
        return null;
    }

    if (
        !header
        || typeof header !== "object"
        || header.alg !== "HS256"
        || header.typ !== "JWT"
    ) {
        return null;
    }

    const refreshSecret = createHmac("sha256", getJwtSecret())
        .update("dfs-server:refresh-token")
        .digest();
    const expectedSignature = createHmac("sha256", refreshSecret)
        .update(`${parts[0]}.${parts[1]}`)
        .digest();
    const suppliedSignature = Buffer.from(parts[2], "base64url");
    if (
        suppliedSignature.length !== expectedSignature.length
        || !timingSafeEqual(suppliedSignature, expectedSignature)
    ) {
        return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (
        !payload
        || typeof payload !== "object"
        || payload.tokenType !== "refresh"
        || typeof payload.sub !== "string"
        || !/^[1-9]\d*$/.test(payload.sub)
        || typeof payload.email !== "string"
        || !payload.email
        || !Number.isInteger(payload.iat)
        || !Number.isInteger(payload.exp)
        || payload.iat > now
        || payload.exp <= now
        || payload.exp <= payload.iat
    ) {
        return null;
    }

    return payload;
}
