import ApiError from "../utils/apiError.js";

function getCredentials(body) {
    const email = typeof body?.email === "string"
        ? body.email.trim().toLowerCase()
        : "";
    const password = typeof body?.password === "string"
        ? body.password
        : "";

    if (!email || !email.includes("@") || !password || password.length > 128) {
        throw new ApiError(400, "A valid email and password are required");
    }

    return { email, password };
}

export function validateSignup(req, res, next) {
    const credentials = getCredentials(req.body);
    if (credentials.password.length < 8) {
        throw new ApiError(400, "Password must be at least 8 characters");
    }

    req.authCredentials = credentials;
    next();
}

export function validateSignin(req, res, next) {
    req.authCredentials = getCredentials(req.body);
    next();
}
