const jwt = require("jsonwebtoken");
const User = require("../models/User");

async function protect(req, res, next) {
  try {
    let token = req.cookies?.token;

    // Check Authorization: Bearer <token> if cookie is not present
    if (!token && req.headers.authorization && req.headers.authorization.startsWith("Bearer ")) {
      token = req.headers.authorization.split(" ")[1];
    }

    if (!token) {
      if (req.originalUrl.startsWith("/api/")) {
        return res.status(401).json({
          success: false,
          message: "Please login to continue."
        });
      }
      return res.redirect("/");
    }

    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    const user = await User.findById(decoded.userId).select("-password");

    if (!user) {
      res.clearCookie("token", cookieOptions());
      if (req.originalUrl.startsWith("/api/")) {
        return res.status(401).json({
          success: false,
          message: "User account no longer exists. Please login again."
        });
      }
      return res.redirect("/");
    }

    req.user = user;
    next();
  } catch (error) {
    res.clearCookie("token", cookieOptions());
    if (req.originalUrl.startsWith("/api/")) {
      const isExpired = error.name === "TokenExpiredError";
      return res.status(401).json({
        success: false,
        message: isExpired ? "Session expired. Please login again." : "Invalid authentication token. Please login again."
      });
    }
    return res.redirect("/");
  }
}

function cookieOptions() {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/"
  };
}

module.exports = { protect, cookieOptions };
