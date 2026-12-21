const crypto = require('node:crypto');

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{8,64}$/;

module.exports = function requestId(req, res, next) {
  const incomingId = req.get('X-Request-Id');
  req.id = typeof incomingId === 'string' && REQUEST_ID_PATTERN.test(incomingId)
    ? incomingId
    : crypto.randomUUID();
  res.setHeader('X-Request-Id', req.id);
  next();
};