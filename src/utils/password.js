import { promisify } from "node:util";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from "node:crypto";

const scrypt = promisify(scryptCallback);
const KEY_LENGTH = 64;

export async function hashPassword(password) {
    const salt = randomBytes(16).toString("hex");
    const hash = await scrypt(password, salt, KEY_LENGTH);
    return `${salt}:${hash.toString("hex")}`;
}

export async function verifyPassword(password, storedHash) {
    const [salt, hashHex] = storedHash.split(":");
    if (!salt || !hashHex) {
        return false;
    }

    const expected = Buffer.from(hashHex, "hex");
    if (expected.length !== KEY_LENGTH) {
        return false;
    }

    const actual = await scrypt(password, salt, KEY_LENGTH);
    return timingSafeEqual(expected, actual);
}
