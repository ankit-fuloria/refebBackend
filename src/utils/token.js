const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const generateToken = (payload) =>
  jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || "7d",
  });

const verifyToken = (token) => jwt.verify(token, process.env.JWT_SECRET);

// Short-lived token used as a session identifier for game features
const generateGameToken = () => crypto.randomBytes(16).toString("hex");

module.exports = { generateToken, verifyToken, generateGameToken };
