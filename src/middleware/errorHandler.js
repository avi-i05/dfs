import { ApiResponse } from "../utils/apiResponse.js";

function errorHandler(err, req, res, next) {
    const statusCode = Number.isInteger(err.statusCode)
        ? err.statusCode
        : Number.isInteger(err.status)
            ? err.status
            : 500;

    if (statusCode >= 500) {
        console.error(err);
    }

    res.status(statusCode).json(new ApiResponse(
        statusCode,
        null,
        statusCode === 500 ? "Internal server error" : err.message
    ));
}

export default errorHandler;
