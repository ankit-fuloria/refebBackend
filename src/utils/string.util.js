// Escapes regex metacharacters so user input can be used safely inside a
// MongoDB $regex filter (avoids unintended pattern matches / ReDoS).
function escapeRegex(str) {
  return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

module.exports = { escapeRegex };
