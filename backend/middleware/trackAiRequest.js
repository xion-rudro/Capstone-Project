import AiRequest from '../models/AiRequest.js';

const getActionName = (req) => {
  const segments = req.path.split('/').filter(Boolean);
  if (segments[0] === 'chat-history' && segments.length > 1) segments[1] = ':documentId';
  return `${req.method} /${segments.join('/')}`;
};

const trackAiRequest = (req, res, next) => {
  const startedAt = Date.now();
  const action = getActionName(req);

  res.once('finish', () => {
    AiRequest.create({
      userId: req.user._id,
      action,
      status: res.statusCode >= 400 ? 'failed' : 'success',
      statusCode: res.statusCode,
      durationMs: Date.now() - startedAt,
    }).catch((error) => console.warn('Could not record AI request:', error.message));
  });

  next();
};

export default trackAiRequest;
